from __future__ import annotations

import logging
import secrets
from pathlib import Path

from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.services import audio as audio_svc
from app.services import sarvam
from app.services.cliffhanger import (
    fallback_cut_ms,
    looks_sensitive,
    validate_cut,
    words_to_sentences,
)
from app.storage import get_storage

log = logging.getLogger("adhoori.pipeline")


def process_story(story_id: str) -> None:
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

    teller = db.one("select * from members where id = ?", (story["teller_id"],))
    asker = db.one("select * from members where id = ?", (story["asker_id"],))
    teller_lang = (teller or {}).get("language") or "ta-IN"
    asker_lang = (asker or {}).get("language") or "hi-IN"

    transcript = loads(artifacts.get("transcript_json"))
    if not transcript:
        words: list[dict] = []
        texts: list[str] = []
        language = teller_lang
        for offset_ms, chunk in audio_svc.split_on_silence(wav_path):
            result = sarvam.transcribe_wav(chunk, language=teller_lang)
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

    duration = audio_svc.duration_ms(wav_path)
    cut_info = loads(artifacts.get("cut_json"))
    if not cut_info:
        decision = sarvam.choose_cut(sentences)
        if looks_sensitive(transcript["transcript"]):
            decision.suspense = False
        cut_ms = validate_cut(decision, sentences, duration)
        suspense = bool(decision.suspense) and cut_ms is not None
        if decision.suspense and cut_ms is None:
            cut_ms = fallback_cut_ms(transcript["words"], duration, sentences=sentences)
            suspense = True
        if not suspense:
            cut_ms = duration
        cut_info = {
            "cut_ms": cut_ms,
            "title": decision.title,
            "follow_up": decision.follow_up,
            "suspense": suspense,
        }
        _save_artifact(story_id, cut_json=dumps(cut_info))

    part1_path = work / "part1.wav"
    part2_path = work / "part2.wav"
    if cut_info["suspense"]:
        audio_svc.cut_wav(wav_path, int(cut_info["cut_ms"]), part1_path, part2_path)
    else:
        part1_path.write_bytes(wav_path.read_bytes())
        audio_svc.write_tone_wav(part2_path, seconds=0.4, freq=1)

    part1_text, part2_text = _split_text(sentences, int(cut_info["cut_ms"]), transcript["transcript"])
    translated_full = transcript["transcript"]
    translated_p1 = part1_text
    translated_p2 = part2_text
    if teller_lang != asker_lang:
        if not pipeline.get("translated_full"):
            translated_full = sarvam.translate_text(transcript["transcript"], teller_lang, asker_lang)
            pipeline["translated_full"] = translated_full
            db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
        else:
            translated_full = pipeline["translated_full"]

        if not pipeline.get("translated_p1"):
            translated_p1 = sarvam.translate_text(part1_text, teller_lang, asker_lang)
            pipeline["translated_p1"] = translated_p1
            db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
        else:
            translated_p1 = pipeline["translated_p1"]

        if not pipeline.get("translated_p2"):
            translated_p2 = sarvam.translate_text(part2_text, teller_lang, asker_lang)
            pipeline["translated_p2"] = translated_p2
            db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
        else:
            translated_p2 = pipeline["translated_p2"]

    family_id = story["family_id"]
    _store_audio(story_id, family_id, "part1_original", teller_lang, part1_path)
    _store_audio(story_id, family_id, "part2_original", teller_lang, part2_path)

    consent = db.one(
        "select * from consents where story_id = ? order by created_at desc",
        (story_id,),
    )
    granted = bool(consent and consent["granted"] and not consent.get("revoked_at"))
    cloned = bool(pipeline.get("cloned"))
    existing_p1 = db.one("select id from audio where story_id = ? and kind = ?", (story_id, "part1"))
    existing_p2 = db.one("select id from audio where story_id = ? and kind = ?", (story_id, "part2"))
    play_part1 = part1_path
    play_part2 = part2_path
    if granted and teller_lang != asker_lang:
        try:
            voice_id = (teller or {}).get("voice_id")
            if not voice_id:
                clip = work / "clone_ref.wav"
                audio_svc.extract_clip(wav_path, clip, 0, 12000)
                voice_id = sarvam.create_voice(clip, f"{teller['name']}-voice", teller_lang)
                db.execute("update members set voice_id = ? where id = ?", (voice_id, teller["id"]))
            cloned_p1 = work / "part1_cloned.wav"
            cloned_p2 = work / "part2_cloned.wav"
            if not (pipeline.get("cloned_p1_ready") and existing_p1):
                sarvam.clone_speech(voice_id, translated_p1, asker_lang, cloned_p1)
                _store_audio(story_id, family_id, "part1", asker_lang, cloned_p1)
                pipeline["cloned_p1_ready"] = True
                db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
            if cut_info["suspense"] and not (pipeline.get("cloned_p2_ready") and existing_p2):
                sarvam.clone_speech(voice_id, translated_p2, asker_lang, cloned_p2)
                _store_audio(story_id, family_id, "part2", asker_lang, cloned_p2)
                pipeline["cloned_p2_ready"] = True
                db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
            cloned = True
        except Exception:
            log.exception("clone failed; falling back to original audio")
            cloned = False
            play_part1 = part1_path
            play_part2 = part2_path
            _store_audio(story_id, family_id, "part1", teller_lang, play_part1)
            if cut_info["suspense"]:
                _store_audio(story_id, family_id, "part2", teller_lang, play_part2)
    else:
        _store_audio(story_id, family_id, "part1", teller_lang, play_part1)
        if cut_info["suspense"]:
            _store_audio(story_id, family_id, "part2", teller_lang, play_part2)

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
            dumps({**pipeline, "cloned": cloned, "consent": granted}),
            story_id,
        ),
    )


def permitted_audio(story: dict) -> dict:
    db = get_db()
    rows = db.query("select * from audio where story_id = ?", (story["id"],))
    by_kind = {row["kind"]: row for row in rows}
    complete = story["status"] == "COMPLETE"
    allowed = ["question", "part1", "part1_original"]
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
