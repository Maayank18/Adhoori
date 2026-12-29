from __future__ import annotations

import threading
from contextlib import contextmanager
from datetime import datetime, timezone

from app.config import get_settings
from app.db import get_db
from app.errors import AppError

_BUDGET_LOCK = threading.Lock()
_KEY_LOCKS: dict[str, threading.Lock] = {}
_KEY_LOCKS_GUARD = threading.Lock()

SARVAM_KINDS = {
    "stt",
    "translate",
    "llm_cut",
    "llm_cmd",
    "tts",
    "voice_create",
    "voice_clone",
    "prism",
    "doc_ai",
}


def _today_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _ensure_table() -> None:
    get_db().execute(
        """
        create table if not exists usage_events (
          day text not null,
          kind text not null,
          scope text not null default 'global',
          calls integer not null default 0,
          units integer not null default 0,
          primary key (day, kind, scope)
        )
        """
    )


@contextmanager
def named_lock(name: str):
    """In-process per-resource lock to avoid duplicate concurrent billable calls."""
    with _KEY_LOCKS_GUARD:
        lock = _KEY_LOCKS.setdefault(name, threading.Lock())
    acquired = lock.acquire(blocking=False)
    try:
        yield acquired
    finally:
        if acquired:
            lock.release()


def _sum_calls(day: str, kinds: set[str], scope: str | None = None) -> int:
    if not kinds:
        return 0
    placeholders = ",".join("?" for _ in kinds)
    params: list = [day, *sorted(kinds)]
    sql = f"select coalesce(sum(calls), 0) as total from usage_events where day = ? and kind in ({placeholders})"
    if scope is not None:
        sql += " and scope = ?"
        params.append(scope)
    row = get_db().one(sql, tuple(params))
    return int(row["total"] or 0) if row else 0


def _sum_units(day: str, kind: str) -> int:
    row = get_db().one(
        "select coalesce(sum(units), 0) as total from usage_events where day = ? and kind = ? and scope = 'global'",
        (day, kind),
    )
    return int(row["total"] or 0) if row else 0


def _increment(day: str, kind: str, scope: str, calls: int, units: int) -> None:
    db = get_db()
    existing = db.one(
        "select calls, units from usage_events where day = ? and kind = ? and scope = ?",
        (day, kind, scope),
    )
    if existing:
        db.execute(
            "update usage_events set calls = ?, units = ? where day = ? and kind = ? and scope = ?",
            (int(existing["calls"]) + calls, int(existing["units"]) + units, day, kind, scope),
        )
    else:
        db.execute(
            "insert into usage_events (day, kind, scope, calls, units) values (?, ?, ?, ?, ?)",
            (day, kind, scope, calls, units),
        )


def check_and_record(kind: str, units: int = 1, family_id: str | None = None) -> None:
    """Enforce daily Sarvam/LiveKit spend caps BEFORE making any paid external call.

    In mock mode (MOCK_AI=true for Sarvam kinds, MOCK_CALLS=true for livekit_token),
    calls are free and not counted against live budgets.
    """
    settings = get_settings()
    if kind in SARVAM_KINDS and settings.mock_ai:
        return
    if kind == "livekit_token" and settings.mock_calls:
        return

    day = _today_utc()
    units = max(0, int(units))

    with _BUDGET_LOCK:
        _ensure_table()

        if kind in SARVAM_KINDS:
            global_calls = _sum_calls(day, SARVAM_KINDS, scope="global")
            if global_calls >= settings.max_daily_sarvam_calls:
                raise AppError(
                    "quota_exceeded",
                    "Daily AI safety limit reached. Try again tomorrow or adjust MAX_DAILY_SARVAM_CALLS.",
                    429,
                )
            if family_id:
                fam_calls = _sum_calls(day, SARVAM_KINDS, scope=f"family:{family_id}")
                if fam_calls >= settings.max_daily_family_calls:
                    raise AppError(
                        "quota_exceeded",
                        "This family has reached today's AI limit. Please try again tomorrow.",
                        429,
                    )

        if kind == "voice_create":
            used = _sum_calls(day, {"voice_create"}, scope="global")
            if used >= settings.max_daily_clone_creations:
                raise AppError("quota_exceeded", "Daily voice-creation limit reached.", 429)
        elif kind == "voice_clone":
            used = _sum_units(day, "voice_clone")
            if used + units > settings.max_daily_clone_chars:
                raise AppError("quota_exceeded", "Daily voice-clone character limit reached.", 429)
        elif kind == "translate":
            used = _sum_units(day, "translate")
            if used + units > settings.max_daily_translate_chars:
                raise AppError("quota_exceeded", "Daily translation character limit reached.", 429)
        elif kind == "tts":
            used = _sum_units(day, "tts")
            if used + units > settings.max_daily_tts_chars:
                raise AppError("quota_exceeded", "Daily narration character limit reached.", 429)
        elif kind in {"llm_cut", "llm_cmd"}:
            used = _sum_calls(day, {"llm_cut", "llm_cmd"}, scope="global")
            if used >= settings.max_daily_llm_calls:
                raise AppError("quota_exceeded", "Daily Sarvam 105B call limit reached.", 429)
        elif kind == "prism":
            used = _sum_calls(day, {"prism"}, scope="global")
            if used >= settings.max_daily_prism_calls:
                raise AppError("quota_exceeded", "Daily Sarvam Prism limit reached.", 429)
        elif kind == "doc_ai":
            used = _sum_calls(day, {"doc_ai"}, scope="global")
            if used >= settings.max_daily_doc_ai_scans:
                raise AppError("quota_exceeded", "Daily Document AI scan limit reached.", 429)
        elif kind == "livekit_token":
            used = _sum_calls(day, {"livekit_token"}, scope="global")
            if used >= settings.max_daily_livekit_tokens:
                raise AppError("quota_exceeded", "Daily call room token limit reached.", 429)
        elif kind == "groq_companion":
            used = _sum_calls(day, {"groq_companion"}, scope="global")
            if used >= settings.max_daily_companion_turns:
                raise AppError("quota_exceeded", "Daily AI Companion limit reached. Try again tomorrow.", 429)

        _increment(day, kind, "global", 1, units)
        if family_id:
            _increment(day, kind, f"family:{family_id}", 1, units)


def today_usage() -> dict:
    settings = get_settings()
    day = _today_utc()
    with _BUDGET_LOCK:
        _ensure_table()
        sarvam_calls = _sum_calls(day, SARVAM_KINDS, scope="global")
        llm_calls = _sum_calls(day, {"llm_cut", "llm_cmd"}, scope="global")
        voice_creates = _sum_calls(day, {"voice_create"}, scope="global")
        prism_calls = _sum_calls(day, {"prism"}, scope="global")
        doc_ai_scans = _sum_calls(day, {"doc_ai"}, scope="global")
        livekit_tokens = _sum_calls(day, {"livekit_token"}, scope="global")
        groq_turns = _sum_calls(day, {"groq_companion"}, scope="global")
        return {
            "day_utc": day,
            "sarvam_calls": {"used": sarvam_calls, "limit": settings.max_daily_sarvam_calls},
            "stt_seconds": {"used": _sum_units(day, "stt"), "calls": _sum_calls(day, {"stt"}, scope="global")},
            "llm_calls": {"used": llm_calls, "limit": settings.max_daily_llm_calls},
            "prism_calls": {"used": prism_calls, "limit": settings.max_daily_prism_calls},
            "doc_ai_scans": {"used": doc_ai_scans, "limit": settings.max_daily_doc_ai_scans},
            "voice_creates": {"used": voice_creates, "limit": settings.max_daily_clone_creations},
            "voice_clone_chars": {"used": _sum_units(day, "voice_clone"), "limit": settings.max_daily_clone_chars},
            "translate_chars": {"used": _sum_units(day, "translate"), "limit": settings.max_daily_translate_chars},
            "tts_chars": {"used": _sum_units(day, "tts"), "limit": settings.max_daily_tts_chars},
            "groq_turns": {"used": groq_turns, "limit": settings.max_daily_companion_turns},
            "livekit_tokens": {"used": livekit_tokens, "limit": settings.max_daily_livekit_tokens},
        }
