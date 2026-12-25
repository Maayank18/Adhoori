from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import FileResponse, Response

from app.auth import require_family
from app.db import get_db, utcnow
from app.errors import AppError
from app.security import is_consent_media_path, public_media_url, verify_media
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
    stories = db.query(
        "select id, teller_id, title, status, question from stories where family_id = ? and status = ?",
        (family["id"], "COMPLETE"),
    )
    waiting = db.query(
        "select id, teller_id, status from stories where family_id = ? and status in ('ADHOORI', 'CALLING', 'PROCESSING')",
        (family["id"],),
    )
    return {"members": members, "completed": stories, "waiting": waiting, "family_name": family["name"]}


@router.post("/transcribe")
async def transcribe_question(file: UploadFile = File(...), family: dict = Depends(require_family)):
    data = await file.read()
    check_audio(len(data))
    settings = get_settings()
    dest = settings.data_dir / "work" / f"ask-{family['id']}.webm"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    wav = dest.with_suffix(".wav")
    from app.services.audio import convert_to_wav

    convert_to_wav(dest, wav)
    member = get_db().one(
        "select language from members where family_id = ? order by created_at asc",
        (family["id"],),
    )
    result = transcribe_wav(wav, language=(member or {}).get("language"))
    return {"transcript": result.get("transcript") or ""}


@router.post("/voice-command")
async def voice_command(file: UploadFile = File(...), family: dict = Depends(require_family)):
    data = await file.read()
    check_audio(len(data))
    settings = get_settings()
    dest = settings.data_dir / "work" / f"cmd-{family['id']}.webm"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    wav = dest.with_suffix(".wav")
    from app.services.audio import convert_to_wav

    convert_to_wav(dest, wav)
    transcript = transcribe_wav(wav).get("transcript") or ""
    result = understand_command(transcript)
    return {"transcript": transcript, **result.model_dump()}


@router.delete("/members/{member_id}/data")
def delete_member_data(member_id: str, family: dict = Depends(require_family)):
    db = get_db()
    member = db.one("select * from members where id = ? and family_id = ?", (member_id, family["id"]))
    if not member:
        raise AppError("not_found", "Family member not found.", 404)
    stories = db.query("select id from stories where teller_id = ? or asker_id = ?", (member_id, member_id))
    storage = get_storage()
    for story in stories:
        storage.delete_prefix(f"{family['id']}/{story['id']}")
        db.execute("delete from audio where story_id = ?", (story["id"],))
        db.execute("delete from consents where story_id = ?", (story["id"],))
        db.execute(
            "update stories set transcript_original = null, transcript_translated = null, transcript_part1 = null, transcript_part2 = null, translated_part1 = null, translated_part2 = null where id = ?",
            (story["id"],),
        )
    if member.get("voice_id"):
        delete_voice(member["voice_id"])
        db.execute("update members set voice_id = null where id = ?", (member_id,))
    db.execute("update consents set revoked_at = ? where member_id = ?", (utcnow(), member_id))
    return {"ok": True}


@router.get("/sample")
def sample_story():
    from app.fixtures.sample import SAMPLE_STORY
    from app.services.audio import write_tone_wav

    settings = get_settings()
    folder = settings.data_dir / "files" / "sample"
    folder.mkdir(parents=True, exist_ok=True)
    part1 = folder / "part1.wav"
    if not part1.exists():
        write_tone_wav(part1, seconds=8, freq=196)
        write_tone_wav(folder / "part2.wav", seconds=5, freq=247)
    return {
        "title": SAMPLE_STORY["title"],
        "question": SAMPLE_STORY["question_hi"],
        "teller_name": "Nani",
        "asker_name": "Riya",
        "transcript_part1": SAMPLE_STORY["part1_hi"],
        "transcript_part2": SAMPLE_STORY["part2_hi"],
        "follow_up": SAMPLE_STORY["follow_up"],
        "part1_url": public_media_url("sample/part1.wav"),
        "photo_url": "/sample-wedding.svg",
    }
