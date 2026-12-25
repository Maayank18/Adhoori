from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request

from app.auth import elder_link_or_404, require_family
from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.services.calls import create_join_token, verify_webhook

router = APIRouter()


def _start_call(story: dict, role: str) -> dict:
    db = get_db()
    if story["status"] not in {"ADHOORI", "CALLING"}:
        raise AppError("conflict", "This story is not waiting for a call.", 409)
    current = db.one(
        "select * from calls where story_id = ? and completed_at is null order by created_at desc",
        (story["id"],),
    )
    if not current:
        room = f"adhoori-{story['id'][:8]}-{new_id()[:8]}"
        call_id = new_id()
        db.execute(
            "insert into calls (id, story_id, room, overlap_seconds, processed_events, created_at) values (?, ?, ?, ?, ?, ?)",
            (call_id, story["id"], room, 0, "[]", utcnow()),
        )
        current = db.one("select * from calls where id = ?", (call_id,))
    db.execute("update stories set status = ? where id = ?", ("CALLING", story["id"]))
    identity = f"{role}-{story['asker_id'] if role == 'asker' else story['teller_id']}"
    member_id = story["asker_id"] if role == "asker" else story["teller_id"]
    member = db.one("select name from members where id = ?", (member_id,))
    token = create_join_token(current["room"], identity, member["name"] if member else role)
    return {"call_id": current["id"], "story_id": story["id"], **token}


@router.post("/stories/{story_id}/call")
def asker_call(story_id: str, family: dict = Depends(require_family)):
    story = get_db().one("select * from stories where id = ? and family_id = ?", (story_id, family["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    return _start_call(story, "asker")


@router.post("/ask/{token}/call")
def elder_call(token: str):
    link = elder_link_or_404(token)
    story = get_db().one("select * from stories where id = ?", (link["story_id"],))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    return _start_call(story, "teller")


@router.post("/stories/{story_id}/call/heartbeat")
def mock_heartbeat(story_id: str, family: dict = Depends(require_family)):
    return _heartbeat(story_id, family_id=family["id"])


@router.post("/ask/{token}/call/heartbeat")
def elder_heartbeat(token: str):
    link = elder_link_or_404(token)
    return _heartbeat(link["story_id"])


@router.post("/stories/{story_id}/call/end")
def end_call(story_id: str, family: dict = Depends(require_family)):
    return _finish_if_needed(story_id, family["id"])


@router.post("/webhooks/livekit")
async def livekit_webhook(request: Request):
    body = (await request.body()).decode("utf-8")
    event = verify_webhook(body, request.headers.get("Authorization") or request.headers.get("Authorize"))
    _apply_event(event)
    return {"ok": True}


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _live_overlap(call: dict, now: datetime) -> int:
    overlap = int(call["overlap_seconds"] or 0)
    both_since = _parse_iso(call.get("both_since"))
    if both_since and not call.get("completed_at"):
        overlap += max(0, int((now - both_since).total_seconds()))
    return overlap


def _heartbeat(story_id: str, family_id: str | None = None) -> dict:
    settings = get_settings()
    db = get_db()
    story = db.one("select * from stories where id = ?", (story_id,))
    if not story or (family_id and story["family_id"] != family_id):
        raise AppError("not_found", "Story not found.", 404)
    call = db.one("select * from calls where story_id = ? order by created_at desc", (story_id,))
    if not call:
        raise AppError("conflict", "No call is in progress.", 409)
    now = datetime.now(timezone.utc)
    if story["status"] == "COMPLETE":
        return {"status": "COMPLETE", "overlap_seconds": _live_overlap(call, now)}
    overlap = _live_overlap(call, now)
    if settings.mock_calls and not call.get("both_since"):
        overlap += 5
        db.execute("update calls set overlap_seconds = ? where id = ?", (overlap, call["id"]))
    if overlap >= settings.unlock_overlap_seconds:
        _complete(story_id, call["id"], overlap)
        return {"status": "COMPLETE", "overlap_seconds": overlap, "needed": settings.unlock_overlap_seconds}
    return {"status": story["status"], "overlap_seconds": overlap, "needed": settings.unlock_overlap_seconds}


def _finish_if_needed(story_id: str, family_id: str) -> dict:
    db = get_db()
    story = db.one("select * from stories where id = ? and family_id = ?", (story_id, family_id))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    call = db.one("select * from calls where story_id = ? order by created_at desc", (story_id,))
    now = datetime.now(timezone.utc)
    overlap = _live_overlap(call, now) if call else 0
    if call and overlap >= get_settings().unlock_overlap_seconds:
        _complete(story_id, call["id"], overlap)
        return {"status": "COMPLETE", "overlap_seconds": overlap}
    if call and call.get("both_since"):
        db.execute(
            "update calls set overlap_seconds = ?, both_since = null, asker_joined_at = null where id = ?",
            (overlap, call["id"]),
        )
    if story["status"] != "COMPLETE":
        db.execute("update stories set status = ? where id = ?", ("ADHOORI", story_id))
    return {"status": "COMPLETE" if story["status"] == "COMPLETE" else "ADHOORI", "overlap_seconds": overlap}


def _complete(story_id: str, call_id: str, overlap: int) -> None:
    db = get_db()
    db.execute(
        "update calls set overlap_seconds = ?, both_since = null, completed_at = ? where id = ?",
        (overlap, utcnow(), call_id),
    )
    db.execute("update stories set status = ? where id = ?", ("COMPLETE", story_id))


def _apply_event(event) -> None:
    db = get_db()
    event_id = getattr(event, "id", None) or ""
    room_name = getattr(getattr(event, "room", None), "name", None)
    if not room_name:
        return
    call = db.one("select * from calls where room = ?", (room_name,))
    if not call:
        return
    seen = loads(call.get("processed_events"), [])
    if event_id and event_id in seen:
        return
    kind = getattr(event, "event", "")
    identity = getattr(getattr(event, "participant", None), "identity", "") or ""
    now = datetime.now(timezone.utc)
    asker_joined = call.get("asker_joined_at")
    teller_joined = call.get("teller_joined_at")
    both_since = call.get("both_since")
    overlap = int(call.get("overlap_seconds") or 0)

    if kind == "participant_joined":
        if identity.startswith("asker"):
            asker_joined = now.isoformat()
        if identity.startswith("teller"):
            teller_joined = now.isoformat()
        if asker_joined and teller_joined and not both_since:
            both_since = now.isoformat()
    elif kind in {"participant_left", "participant_connection_aborted"}:
        if both_since:
            started = _parse_iso(both_since)
            if started:
                overlap += max(0, int((now - started).total_seconds()))
            both_since = None
        if identity.startswith("asker"):
            asker_joined = None
        if identity.startswith("teller"):
            teller_joined = None
        story = db.one("select * from stories where id = ?", (call["story_id"],))
        if story and story["status"] != "COMPLETE" and overlap < get_settings().unlock_overlap_seconds:
            db.execute("update stories set status = ? where id = ?", ("ADHOORI", call["story_id"]))

    started = _parse_iso(both_since)
    live = overlap + max(0, int((now - started).total_seconds())) if started else overlap

    if event_id:
        seen.append(event_id)
    db.execute(
        """
        update calls set asker_joined_at = ?, teller_joined_at = ?, both_since = ?,
        overlap_seconds = ?, processed_events = ? where id = ?
        """,
        (asker_joined, teller_joined, both_since, overlap, dumps(seen), call["id"]),
    )
    if live >= get_settings().unlock_overlap_seconds:
        _complete(call["story_id"], call["id"], live)
