from __future__ import annotations

import logging
import secrets
from pathlib import Path

from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.services import audio as audio_svc
from app.services import sarvam
from app.services.budget import named_lock
from app.services.cliffhanger import (
    fallback_cut_ms,
    looks_sensitive,
    validate_cut,
    words_to_sentences,
)
from app.storage import get_storage

log = logging.getLogger("adhoori.pipeline")


def process_story(story_id: str) -> None:
    with named_lock(f"process:{story_id}") as acquired:
        if not acquired:
            log.info("skipping duplicate concurrent processing for story %s", story_id)
            return
        db = get_db()
        story = db.one("select * from stories where id = ?", (story_id,))
        if not story:
            return
        pipeline = loads(story.get("pipeline_json"), {}) or {}
        pipeline["processing_started_at"] = utcnow()
        db.execute(
            "update stories set status = ?, error = null, pipeline_json = ? where id = ?",
            ("PROCESSING", dumps(pipeline), story_id),
        )
        try:
            refreshed = db.one("select * from stories where id = ?", (story_id,))
            if refreshed:
                _run(refreshed)
        except Exception as exc:  # noqa: BLE001
            log.exception("story processing failed")
            db.execute(
                "update stories set status = ?, error = ? where id = ?",
                ("FAILED", "We could not finish this story. Please try again.", story_id),
            )
            if isinstance(exc, AppError):
                db.execute("update stories set error = ? where id = ?", (exc.message, story_id))


def _run(story: dict) -> None:
    db = get_db()
    storage = get_storage()
    settings = get_settings()
    story_id = story["id"]
    artifacts = db.one("select * from processing_artifacts where story_id = ?", (story_id,)) or {}
    pipeline = loads(story.get("pipeline_json"), {}) or {}

    original = db.one(
        "select * from audio where story_id = ? and kind = ? order by created_at desc",
        (story_id, "original"),
    )
    if not original:
        raise AppError("missing_audio", "The original recording is missing.")

    work = settings.data_dir / "work" / story_id
    work.mkdir(parents=True, exist_ok=True)
    src = work / "source.bin"
    src.write_bytes(storage.read(original["path"]))
    wav_path = work / "original.wav"
    if artifacts.get("wav_path") and Path(artifacts["wav_path"]).exists():
        wav_path = Path(artifacts["wav_path"])
    else:
        audio_svc.convert_to_wav(src, wav_path)
        _save_artifact(story_id, wav_path=str(wav_path))

    duration = audio_svc.duration_ms(wav_path)
    max_ms = settings.max_audio_seconds * 1000
    if duration > max_ms + 5000:
        raise AppError(
            "audio_too_long",
            f"Please keep recordings under {settings.max_audio_seconds // 60} minutes.",
            400,
        )

    teller = db.one("select * from members where id = ?", (story["teller_id"],))
    asker = db.one("select * from members where id = ?", (story["asker_id"],))
    teller_lang = (teller or {}).get("language") or "ta-IN"
    asker_lang = (asker or {}).get("language") or "hi-IN"
    family_id = story["family_id"]
    family_members = db.query("select name from members where family_id = ?", (family_id,))
    family_names = [m["name"] for m in family_members if m.get("name")]

    def _set_step(step: str) -> None:
        pipeline["step"] = step
        db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))

    _set_step("listening")
    transcript = loads(artifacts.get("transcript_json"))
    if not transcript:
        words: list[dict] = []
        texts: list[str] = []
        language = teller_lang
        for offset_ms, chunk in audio_svc.split_on_silence(wav_path):
            result = sarvam.transcribe_wav(
                chunk, language=teller_lang, mode="codemix", keyterms=family_names, family_id=family_id
            )
            language = result.get("language_code") or language
            texts.append(result.get("transcript") or "")
            offset = offset_ms / 1000
            for word in result.get("words") or []:
                if word.get("start") is None or word.get("end") is None:
                    continue
                words.append(
                    {
                        "text": word["text"],
                        "start": float(word["start"]) + offset,
                        "end": float(word["end"]) + offset,
                    }
                )
        transcript = {
            "transcript": " ".join(t for t in texts if t).strip(),
            "language_code": language,
            "words": words,
        }
        _save_artifact(story_id, transcript_json=dumps(transcript))

    sentences = loads(artifacts.get("sentences_json"))
    if not sentences:
        sentences = words_to_sentences(transcript["words"])
        _save_artifact(story_id, sentences_json=dumps(sentences))

    _set_step("cutting")
    cut_info = loads(artifacts.get("cut_json"))
    if not cut_info:
        decision = sarvam.choose_cut(sentences, family_id=family_id)
        if looks_sensitive(transcript["transcript"]):
            decision.suspense = False
        # Sarvam Prism second-opinion safety & emotional tone evaluation (best-effort, never breaks pipeline).
        try:
            prism = sarvam.evaluate_story_safety(transcript["transcript"], family_id=family_id)
            pipeline["prism"] = prism
            if prism.get("sensitive"):
                decision.suspense = False
        except Exception as exc:  # noqa: BLE001
            log.warning("sarvam prism safety check skipped for story %s: %s", story_id, exc)
        cut_ms = validate_cut(decision, sentences, duration)
        suspense = bool(decision.suspense) and cut_ms is not None
        if decision.suspense and cut_ms is None:
            cut_ms = fallback_cut_ms(transcript["words"], duration, sentences=sentences)
            suspense = True
        if not suspense:
            cut_ms = duration
        valid_candidates = []
        for cand in decision.candidates or []:
            c_ms = validate_cut(
                decision.model_copy(update={"cut_after": cand.cut_after, "suspense": True}),
                sentences,
                duration,
            )
            if c_ms is not None:
                valid_candidates.append({"cut_after": cand.cut_after, "reason": cand.reason, "cut_ms": c_ms})
        cut_info = {
            "cut_ms": cut_ms,
            "title": decision.title,
            "follow_up": decision.follow_up,
            "suspense": suspense,
            "candidates": valid_candidates,
        }
        _save_artifact(story_id, cut_json=dumps(cut_info))
    pipeline["cut_candidates"] = cut_info.get("candidates") or []

    part1_path = work / "part1.wav"
    part2_path = work / "part2.wav"
    if cut_info["suspense"]:
        audio_svc.cut_wav(wav_path, int(cut_info["cut_ms"]), part1_path, part2_path)
    else:
        part1_path.write_bytes(wav_path.read_bytes())
        audio_svc.write_tone_wav(part2_path, seconds=0.4, freq=1)

    _set_step("translating")
    part1_text, part2_text = _split_text(sentences, int(cut_info["cut_ms"]), transcript["transcript"])
    translated_full = transcript["transcript"]
    translated_p1 = part1_text
    translated_p2 = part2_text
    if teller_lang != asker_lang:
        # Cost optimization: translate part1 and part2 ONCE each, and derive translated_full.
        # Avoids paying 2x for Sarvam-Translate on the same story.
        if not pipeline.get("translated_p1"):
            translated_p1 = sarvam.translate_text(
                part1_text, teller_lang, asker_lang, names=family_names, family_id=family_id
            )
            missing_p1 = sarvam.check_preserved_names(part1_text, translated_p1, family_names)
            if missing_p1:
                log.warning("family names altered in part1 translation: %s", missing_p1)
            pipeline["translated_p1"] = translated_p1
            db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
        else:
            translated_p1 = pipeline["translated_p1"]

        if part2_text.strip():
            if not pipeline.get("translated_p2"):
                translated_p2 = sarvam.translate_text(
                    part2_text, teller_lang, asker_lang, names=family_names, family_id=family_id
                )
                missing_p2 = sarvam.check_preserved_names(part2_text, translated_p2, family_names)
                if missing_p2:
                    log.warning("family names altered in part2 translation: %s", missing_p2)
                pipeline["translated_p2"] = translated_p2
                db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
            else:
                translated_p2 = pipeline["translated_p2"]
        else:
            translated_p2 = ""

        translated_full = " ".join(p for p in (translated_p1, translated_p2) if p).strip()
        pipeline["translated_full"] = translated_full
        db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))

    _set_step("voice")
    _store_audio(story_id, family_id, "part1_original", teller_lang, part1_path)
    _store_audio(story_id, family_id, "part2_original", teller_lang, part2_path)

    # Cached Bulbul v4 Flash narrator intro line per story.
    existing_intro = db.one("select id from audio where story_id = ? and kind = ?", (story_id, "intro"))
    if not existing_intro:
        try:
            intro_text = sarvam.make_intro_line(
                (teller or {}).get("name") or "family",
                (asker or {}).get("name") or "you",
                asker_lang,
            )
            intro_wav = work / "intro.wav"
            sarvam.speak_narration(intro_text, asker_lang, intro_wav, family_id=family_id)
            _store_audio(story_id, family_id, "intro", asker_lang, intro_wav)
            pipeline["intro_text"] = intro_text
        except Exception:
            log.exception("intro narration failed; continuing without intro")

    consent = db.one(
        "select * from consents where story_id = ? order by created_at desc",
        (story_id,),
    )
    granted = bool(consent and consent["granted"] and not consent.get("revoked_at"))
    clone_rejected = pipeline.get("clone_approved") is False
    cloned = bool(pipeline.get("cloned")) and not clone_rejected
    clone_status = "same_language" if teller_lang == asker_lang else "no_consent"
    if clone_rejected:
        clone_status = "rejected"

    existing_p1 = db.one("select id from audio where story_id = ? and kind = ?", (story_id, "part1"))
    existing_p2 = db.one("select id from audio where story_id = ? and kind = ?", (story_id, "part2"))
    play_part1 = part1_path
    play_part2 = part2_path
    if granted and not clone_rejected and teller_lang != asker_lang:
        try:
            voice_id = (teller or {}).get("voice_id")
            if not voice_id:
                clip = work / "clone_ref.wav"
                _, clip_start_ms, clip_len_ms = audio_svc.select_best_clone_clip(wav_path, clip)
                pipeline["clone_clip_ms"] = {"start": clip_start_ms, "length": clip_len_ms}
                voice_id = sarvam.create_voice(clip, f"{teller['name']}-voice", teller_lang, family_id=family_id)
                db.execute("update members set voice_id = ? where id = ?", (voice_id, teller["id"]))
            cloned_p1 = work / "part1_cloned.wav"
            cloned_p2 = work / "part2_cloned.wav"
            if not (pipeline.get("cloned_p1_ready") and existing_p1):
                sarvam.clone_speech(voice_id, translated_p1, asker_lang, cloned_p1, family_id=family_id)
                _store_audio(story_id, family_id, "part1", asker_lang, cloned_p1)
                pipeline["cloned_p1_ready"] = True
                db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
            if cut_info["suspense"] and not (pipeline.get("cloned_p2_ready") and existing_p2):
                sarvam.clone_speech(voice_id, translated_p2, asker_lang, cloned_p2, family_id=family_id)
                _store_audio(story_id, family_id, "part2", asker_lang, cloned_p2)
                pipeline["cloned_p2_ready"] = True
                db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
            cloned = True
            clone_status = "cloned"
        except Exception:
            log.exception("clone failed; falling back to original audio")
            cloned = False
            clone_status = "failed"
            play_part1 = part1_path
            play_part2 = part2_path
            _store_audio(story_id, family_id, "part1", teller_lang, play_part1)
            if cut_info["suspense"]:
                _store_audio(story_id, family_id, "part2", teller_lang, play_part2)
    else:
        cloned = False
        _store_audio(story_id, family_id, "part1", teller_lang, play_part1)
        if cut_info["suspense"]:
            _store_audio(story_id, family_id, "part2", teller_lang, play_part2)

    pipeline["clone_status"] = clone_status
    pipeline["cloned"] = cloned
    pipeline["consent"] = granted
    pipeline["step"] = "done"

    # Compute loudness peaks for real waveform rendering in ReelPlayer.
    p1_audio_file = work / "part1_cloned.wav" if (cloned and (work / "part1_cloned.wav").exists()) else part1_path
    p2_audio_file = work / "part2_cloned.wav" if (cloned and cut_info["suspense"] and (work / "part2_cloned.wav").exists()) else part2_path
    pipeline["peaks"] = {
        "part1": audio_svc.compute_peaks(p1_audio_file, bars=64),
        "part1_original": audio_svc.compute_peaks(part1_path, bars=64),
        "part2": audio_svc.compute_peaks(p2_audio_file, bars=64) if cut_info["suspense"] else [],
        "part2_original": audio_svc.compute_peaks(part2_path, bars=64) if cut_info["suspense"] else [],
    }

    # Build synced subtitle cues for both parts and languages.
    cut_sec = int(cut_info["cut_ms"]) / 1000.0
    p1_orig_cues = [
        {"text": s["text"], "start": round(float(s["start"]), 2), "end": round(float(s["end"]), 2)}
        for s in sentences
        if float(s["end"]) * 1000 <= int(cut_info["cut_ms"]) + 50
    ]
    p2_orig_cues = [
        {
            "text": s["text"],
            "start": round(max(0.0, float(s["start"]) - cut_sec), 2),
            "end": round(max(0.1, float(s["end"]) - cut_sec), 2),
        }
        for s in sentences
        if float(s["end"]) * 1000 > int(cut_info["cut_ms"]) + 50
    ]
    p1_dur = audio_svc.duration_ms(p1_audio_file) / 1000.0
    p2_dur = audio_svc.duration_ms(p2_audio_file) / 1000.0 if cut_info["suspense"] else 0.0
    pipeline["subtitles"] = {
        "part1": _proportion_cues(translated_p1, p1_dur) if translated_p1 != part1_text else p1_orig_cues,
        "part1_original": p1_orig_cues,
        "part2": _proportion_cues(translated_p2, p2_dur) if cut_info["suspense"] and translated_p2 != part2_text else p2_orig_cues,
        "part2_original": p2_orig_cues,
    }

    db.execute(
        """
        update stories set
          status = ?, title = ?, follow_up = ?, cut_ms = ?, suspense = ?,
          transcript_original = ?, transcript_translated = ?,
          transcript_part1 = ?, transcript_part2 = ?,
          translated_part1 = ?, translated_part2 = ?,
          sentences_json = ?, pipeline_json = ?, error = null
        where id = ?
        """,
        (
            "ADHOORI",
            cut_info["title"],
            cut_info["follow_up"],
            int(cut_info["cut_ms"]),
            1 if cut_info["suspense"] else 0,
            transcript["transcript"],
            translated_full,
            part1_text,
            part2_text,
            translated_p1,
            translated_p2,
            dumps(sentences),
            dumps(pipeline),
            story_id,
        ),
    )


def _proportion_cues(text: str, duration_s: float) -> list[dict]:
    import re

    parts = [s.strip() for s in re.split(r"(?<=[।.!?؟])\s+", (text or "").strip()) if s.strip()]
    if not parts:
        return []
    total_chars = sum(max(1, len(p)) for p in parts)
    dur = max(duration_s, len(parts) * 1.2)
    cues: list[dict] = []
    cursor = 0.0
    for idx, part in enumerate(parts):
        share = (max(1, len(part)) / total_chars) * dur
        end = dur if idx == len(parts) - 1 else cursor + share
        cues.append({"text": part, "start": round(cursor, 2), "end": round(end, 2)})
        cursor = end
    return cues


def permitted_audio(story: dict) -> dict:
    db = get_db()
    rows = db.query("select * from audio where story_id = ?", (story["id"],))
    by_kind = {row["kind"]: row for row in rows}
    complete = story["status"] == "COMPLETE"
    allowed = ["intro", "question", "part1", "part1_original"]
    if complete:
        allowed += ["part2", "part2_original", "original"]
    from app.security import public_media_url

    out = {}
    for kind in allowed:
        row = by_kind.get(kind)
        if row:
            out[kind] = {
                "url": public_media_url(row["path"]),
                "language": row["language"],
                "translated": kind in {"part1", "part2"} and bool(loads(story.get("pipeline_json"), {}).get("cloned")),
            }
    return out


def _split_text(sentences: list[dict], cut_ms: int, full: str) -> tuple[str, str]:
    first, second = [], []
    for sentence in sentences:
        if int(float(sentence["end"]) * 1000) <= cut_ms + 50:
            first.append(sentence["text"])
        else:
            second.append(sentence["text"])
    if not first:
        return full, ""
    return " ".join(first).strip(), " ".join(second).strip()


def _store_audio(story_id: str, family_id: str, kind: str, language: str, path: Path) -> None:
    storage = get_storage()
    db = get_db()
    relative = f"{family_id}/{story_id}/{kind}-{secrets.token_hex(8)}.wav"
    storage.save(relative, path.read_bytes())
    existing = db.one("select id from audio where story_id = ? and kind = ?", (story_id, kind))
    if existing:
        db.execute("update audio set path = ?, language = ? where id = ?", (relative, language, existing["id"]))
    else:
        db.execute(
            "insert into audio (id, story_id, kind, language, path, created_at) values (?, ?, ?, ?, ?, ?)",
            (new_id(), story_id, kind, language, relative, utcnow()),
        )


def _save_artifact(story_id: str, **fields) -> None:
    db = get_db()
    current = db.one("select * from processing_artifacts where story_id = ?", (story_id,))
    if not current:
        db.execute(
            "insert into processing_artifacts (story_id, wav_path, transcript_json, sentences_json, cut_json, created_at) values (?, ?, ?, ?, ?, ?)",
            (
                story_id,
                fields.get("wav_path"),
                fields.get("transcript_json"),
                fields.get("sentences_json"),
                fields.get("cut_json"),
                utcnow(),
            ),
        )
        return
    merged = {**current, **fields}
    db.execute(
        "update processing_artifacts set wav_path = ?, transcript_json = ?, sentences_json = ?, cut_json = ? where story_id = ?",
        (
            merged.get("wav_path"),
            merged.get("transcript_json"),
            merged.get("sentences_json"),
            merged.get("cut_json"),
            story_id,
        ),
    )
