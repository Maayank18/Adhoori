from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, UploadFile
from pydantic import BaseModel

from app.auth import require_family
from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.models.schemas import StoryCreate
from app.security import hash_token, new_token
from app.services import sarvam
from app.services.pipeline import permitted_audio, process_story

router = APIRouter()


@router.post("/stories")
def create_story(body: StoryCreate, family: dict = Depends(require_family)):
    db = get_db()
    photo = db.one("select * from photos where id = ? and family_id = ?", (body.photo_id, family["id"]))
    if not photo:
        raise AppError("not_found", "Photo not found.", 404)
    teller = db.one("select * from members where id = ? and family_id = ?", (body.teller_id, family["id"]))
    if not teller:
        raise AppError("not_found", "Please tag the person you want to ask.", 404)
    asker_id = body.asker_id
    if asker_id:
        asker = db.one("select * from members where id = ? and family_id = ?", (asker_id, family["id"]))
        if not asker:
            raise AppError("not_found", "Asker not found.", 404)
    else:
        asker = db.one("select * from members where family_id = ? order by created_at asc", (family["id"],))
        asker_id = asker["id"]
    story_id = new_id()
    db.execute(
        """
        insert into stories (id, family_id, photo_id, asker_id, teller_id, question, status, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (story_id, family["id"], body.photo_id, asker_id, body.teller_id, body.question.strip(), "ASKED", utcnow()),
    )
    token = new_token()
    expires = datetime.now(timezone.utc) + timedelta(hours=get_settings().elder_link_hours)
    db.execute(
        "insert into elder_links (id, story_id, token_hash, expires_at, created_at) values (?, ?, ?, ?, ?)",
        (new_id(), story_id, hash_token(token), expires.isoformat(), utcnow()),
    )
    settings = get_settings()
    link = f"{settings.primary_app_url}/ask/{token}"
    return {
        "id": story_id,
        "status": "ASKED",
        "elder_token": token,
        "elder_link": link,
        "whatsapp_url": f"https://wa.me/?text={_wa_text(teller['name'], link)}",
    }


@router.get("/stories/{story_id}")
def get_story(story_id: str, family: dict = Depends(require_family)):
    db = get_db()
    story = db.one("select * from stories where id = ? and family_id = ?", (story_id, family["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    teller = db.one("select id, name, relation, language from members where id = ?", (story["teller_id"],))
    asker = db.one("select id, name, relation, language from members where id = ?", (story["asker_id"],))
    photo = db.one("select id, path from photos where id = ?", (story["photo_id"],))
    tag = db.one("select x, y from tags where photo_id = ? and member_id = ?", (story["photo_id"], story["teller_id"]))
    from app.security import public_media_url

    complete = story["status"] == "COMPLETE"
    pipeline = loads(story.get("pipeline_json"), {}) or {}
    all_subs = pipeline.get("subtitles") or {}
    all_peaks = pipeline.get("peaks") or {}
    subtitles: dict = {}
    peaks: dict = {}
    for key in ("part1", "part1_original"):
        if key in all_subs:
            subtitles[key] = all_subs[key]
        if key in all_peaks:
            peaks[key] = all_peaks[key]
    if complete:
        for key in ("part2", "part2_original"):
            if key in all_subs:
                subtitles[key] = all_subs[key]
            if key in all_peaks:
                peaks[key] = all_peaks[key]

    payload = {
        "id": story["id"],
        "status": story["status"],
        "question": story["question"],
        "title": story["title"],
        "follow_up": story["follow_up"],
        "cut_ms": story["cut_ms"],
        "error": story["error"],
        "suspense": bool(story["suspense"]) if story["suspense"] is not None else None,
        "teller": teller,
        "asker": asker,
        "photo_url": public_media_url(photo["path"]) if photo else None,
        "tag": tag,
        "audio": permitted_audio(story),
        "transcript_part1": story["translated_part1"] or story["transcript_part1"],
        "transcript_original_part1": story["transcript_part1"],
        "cloned": bool(pipeline.get("cloned")),
        "clone_status": pipeline.get("clone_status") or ("cloned" if pipeline.get("cloned") else "original"),
        "step": pipeline.get("step") or ("done" if story["status"] in {"ADHOORI", "CALLING", "COMPLETE"} else "listening"),
        "subtitles": subtitles,
        "peaks": peaks,
    }
    if complete:
        payload["transcript_part2"] = story["translated_part2"] or story["transcript_part2"]
        payload["transcript_original"] = story["transcript_original"]
        payload["transcript_original_part2"] = story["transcript_part2"]
    return payload


@router.post("/stories/{story_id}/question-voice")
async def upload_asker_question_voice(
    story_id: str,
    consent_granted: bool = Form(...),
    consent_file: UploadFile = File(...),
    voice_file: UploadFile = File(...),
    family: dict = Depends(require_family),
):
    """Clone the asker's question in their own voice into the teller's language (requires recorded consent)."""
    import secrets
    from app.services import audio as audio_svc
    from app.services import sarvam
    from app.storage import check_audio, get_storage

    if not consent_granted:
        return {"ok": True, "cloned": False}
    db = get_db()
    story = db.one("select * from stories where id = ? and family_id = ?", (story_id, family["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    pipeline = loads(story.get("pipeline_json"), {}) or {}
    if pipeline.get("question_cloned"):
        return {"ok": True, "cloned": True, "cached": True}
    asker = db.one("select * from members where id = ?", (story["asker_id"],))
    teller = db.one("select * from members where id = ?", (story["teller_id"],))
    consent_bytes = await consent_file.read()
    voice_bytes = await voice_file.read()
    check_audio(len(consent_bytes))
    check_audio(len(voice_bytes))

    storage = get_storage()
    consent_path = f"{family['id']}/{story_id}/asker_consent-{secrets.token_hex(8)}.webm"
    storage.save(consent_path, consent_bytes)
    db.execute(
        "insert into consents (id, member_id, story_id, granted, audio_path, created_at) values (?, ?, ?, ?, ?, ?)",
        (new_id(), story["asker_id"], story_id, 1, consent_path, utcnow()),
    )

    settings = get_settings()
    work = settings.data_dir / "work" / story_id
    work.mkdir(parents=True, exist_ok=True)
    raw = work / "asker_voice.webm"
    wav = work / "asker_voice.wav"
    clip = work / "asker_clone_ref.wav"
    q_wav = work / "question_cloned.wav"
    try:
        raw.write_bytes(voice_bytes)
        audio_svc.convert_to_wav(raw, wav)
        if audio_svc.duration_ms(wav) > settings.max_short_audio_seconds * 1000 + 2000:
            raise AppError("audio_too_long", "Please keep voice samples under 35 seconds.", 400)

        asker_lang = (asker or {}).get("language") or "hi-IN"
        teller_lang = (teller or {}).get("language") or "ta-IN"
        spoken = pipeline.get("question_translated") or sarvam.translate_text(
            story["question"], asker_lang, teller_lang, family_id=family["id"]
        )
        pipeline["question_translated"] = spoken

        voice_id = (asker or {}).get("voice_id")
        if not voice_id:
            audio_svc.select_best_clone_clip(wav, clip)
            voice_id = sarvam.create_voice(
                clip, f"{(asker or {}).get('name', 'asker')}-voice", asker_lang, family_id=family["id"]
            )
            db.execute("update members set voice_id = ? where id = ?", (voice_id, story["asker_id"]))
        sarvam.clone_speech(voice_id, spoken, teller_lang, q_wav, family_id=family["id"])
        q_path = f"{family['id']}/{story_id}/question-{secrets.token_hex(8)}.wav"
        storage.save(q_path, q_wav.read_bytes())
        existing = db.one("select id from audio where story_id = ? and kind = ?", (story_id, "question"))
        if existing:
            db.execute("update audio set path = ?, language = ? where id = ?", (q_path, teller_lang, existing["id"]))
        else:
            db.execute(
                "insert into audio (id, story_id, kind, language, path, created_at) values (?, ?, ?, ?, ?, ?)",
                (new_id(), story_id, "question", teller_lang, q_path, utcnow()),
            )
        pipeline["question_cloned"] = True
        db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
        return {"ok": True, "cloned": True}
    finally:
        for tmp in (raw, wav, clip, q_wav):
            tmp.unlink(missing_ok=True)


@router.post("/stories/{story_id}/retry")
def retry_story(story_id: str, background: BackgroundTasks, family: dict = Depends(require_family)):
    db = get_db()
    story = db.one("select * from stories where id = ? and family_id = ?", (story_id, family["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    allowed = story["status"] in {"FAILED", "RECORDED"}
    if story["status"] == "PROCESSING":
        pipeline = loads(story.get("pipeline_json"), {}) or {}
        started_raw = pipeline.get("processing_started_at")
        if not started_raw:
            allowed = True
        else:
            try:
                started = datetime.fromisoformat(started_raw)
                if started.tzinfo is None:
                    started = started.replace(tzinfo=timezone.utc)
                allowed = (datetime.now(timezone.utc) - started) >= timedelta(minutes=5)
            except ValueError:
                allowed = True
    if not allowed:
        raise AppError("conflict", "This story cannot be retried right now.", 409)
    db.execute("update stories set status = ?, error = null where id = ?", ("RECORDED", story_id))
    background.add_task(process_story, story_id)
    return {"id": story_id, "status": "PROCESSING"}


class StoryTranslateRequest(BaseModel):
    language: str = "hi-IN"


@router.post("/stories/{story_id}/translate")
def translate_story(story_id: str, body: StoryTranslateRequest, family: dict = Depends(require_family)):
    """Cached multi-language translation for a story's letter card (never leaks locked Part 2)."""
    db = get_db()
    story = db.one("select * from stories where id = ? and family_id = ?", (story_id, family["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    target = (body.language or "hi-IN").strip()
    is_complete = story["status"] == "COMPLETE"
    src_p1 = (story.get("translated_part1") or story.get("transcript_part1") or "").strip()
    src_p2 = (story.get("translated_part2") or story.get("transcript_part2") or "").strip() if is_complete else ""
    if not src_p1:
        raise AppError("not_ready", "This story does not have a transcript yet.", 409)

    pipeline = loads(story.get("pipeline_json"), {}) or {}
    cache = pipeline.get("translations") or {}
    cached_entry = cache.get(target)
    if isinstance(cached_entry, dict) and cached_entry.get("part1"):
        if not is_complete or cached_entry.get("part2"):
            return {
                "language": target,
                "part1": cached_entry["part1"],
                "part2": cached_entry.get("part2") if is_complete else None,
                "cached": True,
            }

    asker = db.one("select language from members where id = ?", (story["asker_id"],))
    src_lang = (asker or {}).get("language") or "hi-IN"
    names = [m["name"] for m in db.query("select name from members where family_id = ?", (family["id"],))]

    # Batch part1 + part2 into a single Sarvam Translate call when complete (50% fewer API calls & ~2x faster).
    if is_complete and src_p2:
        sep = "\n[[[ADHOORI_SPLIT]]]\n"
        combined = f"{src_p1}{sep}{src_p2}"
        translated_all = sarvam.translate_text(combined, source=src_lang, target=target, names=names, family_id=family["id"])
        parts = [p.strip() for p in translated_all.split("[[[ADHOORI_SPLIT]]]")]
        if len(parts) == 2 and all(parts):
            tr_p1, tr_p2 = parts
        else:
            tr_p1 = sarvam.translate_text(src_p1, source=src_lang, target=target, names=names, family_id=family["id"])
            tr_p2 = sarvam.translate_text(src_p2, source=src_lang, target=target, names=names, family_id=family["id"])
    else:
        tr_p1 = sarvam.translate_text(src_p1, source=src_lang, target=target, names=names, family_id=family["id"])
        tr_p2 = None
    cache[target] = {"part1": tr_p1, "part2": tr_p2}
    pipeline["translations"] = cache
    db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story_id))
    return {"language": target, "part1": tr_p1, "part2": tr_p2, "cached": False}


def _wa_text(name: str, link: str) -> str:
    from urllib.parse import quote

    return quote(f"{name}, I have a question for you on Adhoori: {link}")
