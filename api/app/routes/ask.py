from fastapi import APIRouter, BackgroundTasks, File, Form, UploadFile

from app.auth import elder_link_or_404
from app.db import get_db, new_id, utcnow
from app.errors import AppError
from app.security import public_media_url
from app.services.pipeline import process_story
from app.services.sarvam import speak_narration, translate_text
from app.storage import check_audio, get_storage
from app.config import get_settings

router = APIRouter()


def _story_for_token(token: str) -> tuple[dict, dict]:
    link = elder_link_or_404(token)
    story = get_db().one("select * from stories where id = ?", (link["story_id"],))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    return link, story


@router.get("/ask/{token}")
def elder_page(token: str):
    _, story = _story_for_token(token)
    db = get_db()
    asker = db.one("select id, name, language from members where id = ?", (story["asker_id"],))
    teller = db.one("select id, name, language from members where id = ?", (story["teller_id"],))
    photo = db.one("select path from photos where id = ?", (story["photo_id"],))
    question = story["question"]
    spoken = question
    if asker and teller and asker["language"] != teller["language"]:
        spoken = translate_text(question, asker["language"], teller["language"])
    audio_row = db.one("select * from audio where story_id = ? and kind = ?", (story["id"], "question"))
    if not audio_row:
        settings = get_settings()
        dest = settings.data_dir / "work" / story["id"] / "question.wav"
        speak_narration(spoken, teller["language"] if teller else "hi-IN", dest)
        path = f"{story['family_id']}/{story['id']}/question.wav"
        get_storage().save(path, dest.read_bytes())
        db.execute(
            "insert into audio (id, story_id, kind, language, path, created_at) values (?, ?, ?, ?, ?, ?)",
            (new_id(), story["id"], "question", teller["language"] if teller else "hi-IN", path, utcnow()),
        )
        audio_row = {"path": path}
    consent = db.one("select granted from consents where story_id = ? order by created_at desc", (story["id"],))
    return {
        "story_id": story["id"],
        "status": story["status"],
        "question": spoken,
        "question_original": question,
        "asker_name": asker["name"] if asker else "",
        "teller_name": teller["name"] if teller else "",
        "language": teller["language"] if teller else "hi-IN",
        "photo_url": public_media_url(photo["path"]) if photo else None,
        "question_audio_url": public_media_url(audio_row["path"]),
        "consent_granted": None if not consent else bool(consent["granted"]),
        "follow_up": story["follow_up"],
    }


@router.post("/ask/{token}/consent")
async def save_consent(
    token: str,
    granted: bool = Form(...),
    file: UploadFile | None = File(default=None),
):
    _, story = _story_for_token(token)
    path = None
    if file is not None:
        data = await file.read()
        check_audio(len(data))
        path = f"{story['family_id']}/{story['id']}/consent.webm"
        get_storage().save(path, data)
    get_db().execute(
        "insert into consents (id, member_id, story_id, granted, audio_path, created_at) values (?, ?, ?, ?, ?, ?)",
        (new_id(), story["teller_id"], story["id"], 1 if granted else 0, path, utcnow()),
    )
    return {"ok": True, "granted": granted}


@router.post("/ask/{token}/answer")
async def upload_answer(token: str, background: BackgroundTasks, file: UploadFile = File(...)):
    _, story = _story_for_token(token)
    if story["status"] not in {"ASKED", "FAILED"}:
        raise AppError("conflict", "This question already has an answer.", 409)
    data = await file.read()
    check_audio(len(data))
    suffix = "webm"
    if file.filename and "." in file.filename:
        suffix = file.filename.rsplit(".", 1)[-1][:8]
    path = f"{story['family_id']}/{story['id']}/original.{suffix}"
    get_storage().save(path, data)
    db = get_db()
    existing = db.one("select id from audio where story_id = ? and kind = ?", (story["id"], "original"))
    if existing:
        db.execute("update audio set path = ? where id = ?", (path, existing["id"]))
    else:
        teller = db.one("select language from members where id = ?", (story["teller_id"],))
        db.execute(
            "insert into audio (id, story_id, kind, language, path, created_at) values (?, ?, ?, ?, ?, ?)",
            (new_id(), story["id"], "original", teller["language"] if teller else None, path, utcnow()),
        )
    db.execute("update stories set status = ? where id = ?", ("RECORDED", story["id"]))
    background.add_task(process_story, story["id"])
    return {"ok": True, "status": "PROCESSING", "story_id": story["id"]}
