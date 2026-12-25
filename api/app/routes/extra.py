import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse, Response

from app.auth import require_family
from app.db import get_db, utcnow
from app.errors import AppError
from app.security import is_consent_media_path, public_media_url, verify_media
from app.services.budget import today_usage
from app.services.sarvam import delete_voice, transcribe_wav, understand_command
from app.storage import check_audio, get_storage
from app.config import get_settings

router = APIRouter()


@router.get("/health")
def health():
    settings = get_settings()
    return {
        "ok": True,
        "mock_ai": settings.mock_ai,
        "mock_calls": settings.mock_calls,
        "demo_mode": settings.is_demo_mode,
        "storage": "supabase" if settings.use_supabase else "local",
        "database": "sqlite",
        "usage_today": today_usage(),
    }


@router.get("/media/{path:path}")
def media(path: str, exp: int, sig: str):
    if is_consent_media_path(path):
        raise AppError("forbidden", "Consent recordings are private.", 403)
    if ".." in path.replace("\\", "/").split("/") or path.startswith("/"):
        raise AppError("forbidden", "Invalid file path.", 403)
    if not verify_media(path, exp, sig):
        raise AppError("forbidden", "This audio link has expired.", 403)
    storage = get_storage()
    if get_settings().use_supabase:
        data = storage.read(path)
        return Response(content=data, media_type=storage.content_type(path))
    file_path = storage.resolve(path)
    if not file_path.exists():
        raise AppError("not_found", "File not found.", 404)
    return FileResponse(file_path, media_type=storage.content_type(path))


@router.get("/courtyard")
def courtyard(family: dict = Depends(require_family)):
    db = get_db()
    members = db.query("select id, name, relation, language from members where family_id = ?", (family["id"],))
    member_names = {m["id"]: m["name"] for m in members}
    stories = db.query(
        "select id, teller_id, title, status, question from stories where family_id = ? and status = ?",
        (family["id"], "COMPLETE"),
    )
    waiting = db.query(
        "select id, teller_id, title, status, question from stories where family_id = ? and status in ('ADHOORI', 'CALLING', 'PROCESSING')",
        (family["id"],),
    )
    for item in stories:
        item["teller_name"] = member_names.get(item["teller_id"], "")
    for item in waiting:
        item["teller_name"] = member_names.get(item["teller_id"], "")
    return {"members": members, "completed": stories, "waiting": waiting, "family_name": family["name"]}


@router.post("/transcribe")
async def transcribe_question(file: UploadFile = File(...), family: dict = Depends(require_family)):
    from app.services.audio import convert_to_wav, duration_ms

    data = await file.read()
    check_audio(len(data))
    settings = get_settings()
    dest = settings.data_dir / "work" / f"ask-{family['id']}.webm"
    wav = dest.with_suffix(".wav")
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        dest.write_bytes(data)
        convert_to_wav(dest, wav)
        if duration_ms(wav) > settings.max_short_audio_seconds * 1000 + 2000:
            raise AppError(
                "audio_too_long",
                f"Please keep spoken questions under {settings.max_short_audio_seconds} seconds.",
                400,
            )
        members = get_db().query(
            "select name, language from members where family_id = ? order by created_at asc",
            (family["id"],),
        )
        lang = members[0].get("language") if members else None
        keyterms = [m["name"] for m in members if m.get("name")]
        result = transcribe_wav(wav, language=lang, mode="codemix", keyterms=keyterms, family_id=family["id"])
        return {"transcript": result.get("transcript") or ""}
    finally:
        dest.unlink(missing_ok=True)
        wav.unlink(missing_ok=True)


@router.post("/voice-command")
async def voice_command(file: UploadFile = File(...), family: dict = Depends(require_family)):
    from app.services.audio import convert_to_wav, duration_ms

    data = await file.read()
    check_audio(len(data))
    settings = get_settings()
    dest = settings.data_dir / "work" / f"cmd-{family['id']}.webm"
    wav = dest.with_suffix(".wav")
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        dest.write_bytes(data)
        convert_to_wav(dest, wav)
        if duration_ms(wav) > settings.max_short_audio_seconds * 1000 + 2000:
            raise AppError(
                "audio_too_long",
                f"Please keep voice commands under {settings.max_short_audio_seconds} seconds.",
                400,
            )
        members = get_db().query("select name from members where family_id = ?", (family["id"],))
        keyterms = [m["name"] for m in members if m.get("name")]
        transcript = (
            transcribe_wav(wav, mode="codemix", keyterms=keyterms, family_id=family["id"]).get("transcript") or ""
        )
        result = understand_command(transcript, family_id=family["id"])
        return {"transcript": transcript, **result.model_dump()}
    finally:
        dest.unlink(missing_ok=True)
        wav.unlink(missing_ok=True)


@router.delete("/members/{member_id}/data")
def delete_member_data(member_id: str, family: dict = Depends(require_family)):
    db = get_db()
    settings = get_settings()
    member = db.one("select * from members where id = ? and family_id = ?", (member_id, family["id"]))
    if not member:
        raise AppError("not_found", "Family member not found.", 404)
    stories = db.query("select id from stories where teller_id = ? or asker_id = ?", (member_id, member_id))
    storage = get_storage()
    for story in stories:
        storage.delete_prefix(f"{family['id']}/{story['id']}")
        work_dir = settings.data_dir / "work" / story["id"]
        if work_dir.exists():
            shutil.rmtree(work_dir, ignore_errors=True)
        db.execute("delete from processing_artifacts where story_id = ?", (story["id"],))
        db.execute("delete from audio where story_id = ?", (story["id"],))
        db.execute("delete from consents where story_id = ?", (story["id"],))
        db.execute(
            """
            update stories set
              transcript_original = null, transcript_translated = null,
              transcript_part1 = null, transcript_part2 = null,
              translated_part1 = null, translated_part2 = null,
              sentences_json = null, pipeline_json = null
            where id = ?
            """,
            (story["id"],),
        )
    if member.get("voice_id"):
        delete_voice(member["voice_id"])
        db.execute("update members set voice_id = null where id = ?", (member_id,))
    db.execute("update consents set revoked_at = ? where member_id = ?", (utcnow(), member_id))
    return {"ok": True}


def _find_sample_asset(fixtures_dir: Path, stem: str) -> Path | None:
    for ext in (".wav", ".mp3", ".m4a", ".ogg"):
        candidate = fixtures_dir / f"{stem}{ext}"
        if candidate.exists() and candidate.stat().st_size > 0:
            return candidate
    return None


@router.get("/sample")
def sample_story():
    from app.fixtures.sample import SAMPLE_STORY
    from app.services.audio import compute_peaks, write_tone_wav

    settings = get_settings()
    storage = get_storage()
    fixtures_dir = Path(__file__).resolve().parents[1] / "fixtures" / "sample_audio"
    folder = settings.data_dir / "files" / "sample"
    folder.mkdir(parents=True, exist_ok=True)

    real_part1 = _find_sample_asset(fixtures_dir, "part1")
    real_part2 = _find_sample_asset(fixtures_dir, "part2")
    real_original = _find_sample_asset(fixtures_dir, "original")
    using_real_audio = bool(real_part1 and real_part2)

    if real_part1:
        p1_key = f"sample/{real_part1.name}"
        if not storage.exists(p1_key):
            storage.save(p1_key, real_part1.read_bytes())
        p1_peaks_path = real_part1
    else:
        p1_key = "sample/part1.wav"
        local_p1 = folder / "part1.wav"
        if not local_p1.exists():
            write_tone_wav(local_p1, seconds=8, freq=196)
        if not storage.exists(p1_key):
            storage.save(p1_key, local_p1.read_bytes())
        p1_peaks_path = local_p1

    if real_part2:
        p2_key = f"sample/{real_part2.name}"
        if not storage.exists(p2_key):
            storage.save(p2_key, real_part2.read_bytes())
        p2_peaks_path = real_part2
    else:
        p2_key = "sample/part2.wav"
        local_p2 = folder / "part2.wav"
        if not local_p2.exists():
            write_tone_wav(local_p2, seconds=5, freq=247)
        if not storage.exists(p2_key):
            storage.save(p2_key, local_p2.read_bytes())
        p2_peaks_path = local_p2

    original_url = None
    orig_peaks: list[float] = []
    if real_original:
        orig_key = f"sample/{real_original.name}"
        if not storage.exists(orig_key):
            storage.save(orig_key, real_original.read_bytes())
        original_url = public_media_url(orig_key)
        orig_peaks = compute_peaks(real_original, bars=64)

    return {
        "title": SAMPLE_STORY["title"],
        "question": SAMPLE_STORY["question_hi"],
        "teller_name": "Nani",
        "asker_name": "Riya",
        "transcript_part1": SAMPLE_STORY["part1_hi"],
        "transcript_part2": SAMPLE_STORY["part2_hi"],
        "follow_up": SAMPLE_STORY["follow_up"],
        "part1_url": public_media_url(p1_key),
        "part2_url": public_media_url(p2_key),
        "original_url": original_url,
        "peaks": {
            "part1": compute_peaks(p1_peaks_path, bars=64),
            "part2": compute_peaks(p2_peaks_path, bars=64),
            "original": orig_peaks,
        },
        "using_real_audio": using_real_audio,
        "photo_url": "/sample-wedding.jpg",
    }
