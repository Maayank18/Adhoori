from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends

from app.auth import require_family
from app.config import get_settings
from app.db import get_db, loads, new_id, utcnow
from app.errors import AppError
from app.models.schemas import StoryCreate
from app.security import hash_token, new_token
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
    link = f"{settings.app_url.rstrip('/')}/ask/{token}"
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
        "cloned": bool(loads(story.get("pipeline_json"), {}).get("cloned")),
    }
    if complete:
        payload["transcript_part2"] = story["translated_part2"] or story["transcript_part2"]
        payload["transcript_original"] = story["transcript_original"]
        payload["transcript_original_part2"] = story["transcript_part2"]
    return payload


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


def _wa_text(name: str, link: str) -> str:
    from urllib.parse import quote

    return quote(f"{name}, I have a question for you on Adhoori: {link}")
