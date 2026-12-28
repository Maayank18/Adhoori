from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth import require_member
from app.config import get_settings
from app.db import get_db, loads, new_id, utcnow
from app.errors import AppError
from app.routes.home import can_view_memory
from app.security import hash_token, new_token, public_media_url
from app.services.pipeline import permitted_audio

router = APIRouter()


class ShareCreate(BaseModel):
    expires_hours: int = Field(default=72, ge=1, le=720)


def _is_expired(value: str | None) -> bool:
    if not value:
        return True
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt < datetime.now(timezone.utc)


@router.post("/memories/{memory_id}/shares")
def create_share_link(memory_id: str, body: ShareCreate | None = None, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    memory = db.one("select * from memories where id = ? and family_id = ?", (memory_id, family["id"]))
    if not memory:
        raise AppError("not_found", "Memory not found.", 404)
    if memory["author_id"] != me["id"]:
        raise AppError("forbidden", "Only the author can create a share link.", 403)
    hours = body.expires_hours if body else 72
    token = new_token()
    share_id = new_id()
    expires = (datetime.now(timezone.utc) + timedelta(hours=hours)).isoformat()
    db.execute(
        """
        insert into share_links (id, family_id, memory_id, created_by_id, token_hash, expires_at, created_at)
        values (?, ?, ?, ?, ?, ?, ?)
        """,
        (share_id, family["id"], memory_id, me["id"], hash_token(token), expires, utcnow()),
    )
    settings = get_settings()
    share_url = f"{settings.primary_app_url}/share/{token}"
    label = memory["title"].strip() or "a speaking photo"
    wa_text = quote(f"Listen to {label} on Adhoori: {share_url}")
    return {
        "id": share_id,
        "token": token,
        "share_url": share_url,
        "whatsapp_url": f"https://wa.me/?text={wa_text}",
        "expires_at": expires,
    }


@router.get("/memories/{memory_id}/shares")
def list_share_links(memory_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    memory = db.one("select author_id, family_id from memories where id = ? and family_id = ?", (memory_id, auth["family"]["id"]))
    if not memory:
        raise AppError("not_found", "Memory not found.", 404)
    if memory["author_id"] != auth["member"]["id"]:
        raise AppError("forbidden", "Only the author can manage share links.", 403)
    rows = db.query(
        "select id, expires_at, revoked_at, created_at from share_links where memory_id = ? order by created_at desc",
        (memory_id,),
    )
    return {"shares": rows}


@router.delete("/shares/{share_id}")
def revoke_share_link(share_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    row = db.one(
        "select id, created_by_id from share_links where id = ? and family_id = ?",
        (share_id, auth["family"]["id"]),
    )
    if not row:
        raise AppError("not_found", "Share link not found.", 404)
    if row["created_by_id"] != auth["member"]["id"]:
        raise AppError("forbidden", "Only the author can revoke this share link.", 403)
    db.execute("update share_links set revoked_at = ? where id = ?", (utcnow(), share_id))
    return {"ok": True}


@router.get("/share/{token}")
def view_shared_memory(token: str):
    """Strictly isolated public endpoint: exposes ONLY the single shared memory.

    Never reveals the Aangan tree, other members, other memories, private replies,
    consent recordings, or the locked ending of an ADHOORI story.
    """
    db = get_db()
    link = db.one("select * from share_links where token_hash = ?", (hash_token(token),))
    if not link or link.get("revoked_at"):
        raise AppError("not_found", "This share link is no longer active.", 404)
    if _is_expired(link.get("expires_at")):
        raise AppError("expired", "This share link has expired.", 410)

    memory = db.one("select * from memories where id = ?", (link["memory_id"],))
    if not memory:
        raise AppError("not_found", "This memory is no longer available.", 404)

    author = db.one("select name from members where id = ?", (memory["author_id"],))
    photo = db.one("select path from photos where id = ?", (memory["photo_id"],))
    pipeline = loads(memory.get("pipeline_json"), {}) or {}
    audio_url = public_media_url(pipeline["audio_path"]) if pipeline.get("audio_path") else None
    status = memory["status"]
    is_locked = memory["kind"] == "adhoori" and status != "COMPLETE"

    if memory.get("story_id"):
        story = db.one("select * from stories where id = ?", (memory["story_id"],))
        if story:
            status = story["status"]
            is_locked = memory["kind"] == "adhoori" and status != "COMPLETE"
            audio_map = permitted_audio(story)
            if audio_map.get("part1"):
                audio_url = audio_map["part1"]["url"]

    return {
        "title": memory["title"] or "A speaking photo",
        "author_name": author["name"] if author else "Someone dear",
        "photo_url": public_media_url(photo["path"]) if photo else None,
        "kind": memory["kind"],
        "status": status,
        "is_locked": is_locked,
        "audio_url": audio_url,
        "peaks": pipeline.get("peaks") or [],
        "language": memory["language"],
        "cloned": bool(memory.get("cloned")),
        "expires_at": link["expires_at"],
    }


@router.get("/universe")
def memory_universe(auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    fid = family["id"]

    members = db.query("select id, name, relation, language from members where family_id = ? order by created_at asc", (fid,))
    photos = {p["id"]: public_media_url(p["path"]) for p in db.query("select id, path from photos where family_id = ?", (fid,))}
    heard_ids = {
        r["memory_id"]
        for r in db.query("select memory_id from memory_visibility where member_id = ? and heard_at is not null", (me["id"],))
    }
    all_memories = db.query("select * from memories where family_id = ? order by created_at desc", (fid,))

    people = []
    for member in members:
        items = []
        for m in all_memories:
            if m["author_id"] != member["id"]:
                continue
            if not can_view_memory(m, me["id"], fid):
                continue
            pipeline = loads(m.get("pipeline_json"), {}) or {}
            audio_url = public_media_url(pipeline["audio_path"]) if pipeline.get("audio_path") else None
            status = m["status"]
            if m.get("story_id"):
                story = db.one("select * from stories where id = ?", (m["story_id"],))
                if story:
                    status = story["status"]
                    audio_map = permitted_audio(story)
                    if audio_map.get("part1"):
                        audio_url = audio_map["part1"]["url"]
            items.append(
                {
                    "id": m["id"],
                    "title": m["title"] or f"From {member['name']}",
                    "kind": m["kind"],
                    "status": status,
                    "photo_url": photos.get(m["photo_id"]),
                    "audio_url": audio_url,
                    "peaks": pipeline.get("peaks") or [],
                    "language": m.get("language") or "hi-IN",
                    "transcript": m.get("transcript_original") if (m["kind"] == "open" or status == "COMPLETE") else None,
                    "cloned": bool(m.get("cloned")),
                    "heard": m["id"] in heard_ids,
                    "story_id": m.get("story_id"),
                    "created_at": m["created_at"],
                }
            )
        if items:
            people.append(
                {
                    "id": member["id"],
                    "name": member["name"],
                    "relation": member["relation"] or "Family",
                    "memories": items,
                }
            )

    unread = db.one("select count(*) as total from notifications where member_id = ? and read_at is null", (me["id"],))
    return {
        "people": people,
        "unread_notifications": int(unread["total"] or 0) if unread else 0,
    }
