from __future__ import annotations

import json
import secrets
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, UploadFile
from pydantic import BaseModel, Field

from app.auth import require_member
from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.routes.home import can_view_memory
from app.routes.identity import _notify
from app.security import public_media_url
from app.services import audio as audio_svc
from app.services.pipeline import permitted_audio, process_story
from app.storage import check_audio, check_image, get_storage

router = APIRouter()

ALLOWED_VISIBILITY = {"private", "circle", "selected", "all"}
ALLOWED_CIRCLES = {"family", "friends", "others"}
ALLOWED_REACTIONS = {"♥", "🥹", "🙏", "😂", "✨"}


class VisibilityUpdate(BaseModel):
    visibility: str = "private"
    circles: list[str] = Field(default_factory=list)
    member_ids: list[str] = Field(default_factory=list)


def _memory_or_403(memory_id: str, viewer_id: str, family_id: str) -> dict:
    db = get_db()
    memory = db.one("select * from memories where id = ? and family_id = ?", (memory_id, family_id))
    if not memory:
        raise AppError("not_found", "Memory not found.", 404)
    if not can_view_memory(memory, viewer_id, family_id):
        raise AppError("forbidden", "You do not have permission to view this memory.", 403)
    return memory


def _recipient_ids(memory: dict) -> list[str]:
    db = get_db()
    author_id = memory["author_id"]
    fid = memory["family_id"]
    vis = memory.get("visibility") or "private"
    if vis == "private":
        return []
    if vis == "all":
        rows = db.query("select id from members where family_id = ? and id != ?", (fid, author_id))
        return [r["id"] for r in rows]
    if vis == "selected":
        rows = db.query(
            "select member_id from memory_visibility where memory_id = ? and member_id != ?",
            (memory["id"], author_id),
        )
        return [r["member_id"] for r in rows]
    if vis == "circle":
        allowed = set(loads(memory.get("allowed_circles_json"), []) or [])
        if not allowed:
            return []
        members = db.query("select id, relation from members where family_id = ? and id != ?", (fid, author_id))
        out = []
        for m in members:
            edge = db.one(
                "select circle from relationships where from_member_id = ? and to_member_id = ?",
                (author_id, m["id"]),
            )
            if edge and edge["circle"] in allowed:
                out.append(m["id"])
            elif not edge and "family" in allowed and (m.get("relation") or "").lower() not in {"friend", "friends", "other", "others"}:
                out.append(m["id"])
        return out
    return []


@router.post("/memories")
async def create_memory(
    background: BackgroundTasks,
    photo: UploadFile | None = File(default=None),
    photo_id: str | None = Form(default=None),
    audio: UploadFile = File(...),
    title: str = Form(default=""),
    kind: str = Form(default="open"),
    visibility: str = Form(default="private"),
    circles: str = Form(default="[]"),
    member_ids: str = Form(default="[]"),
    consent_granted: bool = Form(default=False),
    consent_file: UploadFile | None = File(default=None),
    auth: dict = Depends(require_member),
):
    db = get_db()
    storage = get_storage()
    settings = get_settings()
    family = auth["family"]
    me = auth["member"]
    fid = family["id"]

    clean_kind = "adhoori" if kind == "adhoori" else "open"
    clean_vis = visibility if visibility in ALLOWED_VISIBILITY else "private"
    try:
        parsed_circles = [c for c in json.loads(circles or "[]") if c in ALLOWED_CIRCLES]
    except Exception:
        parsed_circles = []
    try:
        parsed_members = [str(m) for m in json.loads(member_ids or "[]") if m]
    except Exception:
        parsed_members = []

    if photo is None and not photo_id:
        raise AppError("missing_photo", "Please attach a photo for this memory.", 400)

    resolved_photo_id = photo_id
    if photo is not None:
        img_bytes = await photo.read()
        check_image(photo.content_type, len(img_bytes))
        resolved_photo_id = new_id()
        ext = "jpg"
        if photo.content_type == "image/png":
            ext = "png"
        elif photo.content_type == "image/webp":
            ext = "webp"
        p_path = f"{fid}/photos/{resolved_photo_id}.{ext}"
        storage.save(p_path, img_bytes)
        db.execute(
            "insert into photos (id, family_id, path, created_at) values (?, ?, ?, ?)",
            (resolved_photo_id, fid, p_path, utcnow()),
        )
    else:
        existing_photo = db.one("select id from photos where id = ? and family_id = ?", (resolved_photo_id, fid))
        if not existing_photo:
            raise AppError("not_found", "Photo not found.", 404)

    audio_bytes = await audio.read()
    check_audio(len(audio_bytes))
    memory_id = new_id()
    suffix = "webm"
    if audio.filename and "." in audio.filename:
        suffix = audio.filename.rsplit(".", 1)[-1][:8]
    audio_path = f"{fid}/memories/{memory_id}/voice-{secrets.token_hex(8)}.{suffix}"
    storage.save(audio_path, audio_bytes)

    # Optional spoken consent for future translation/voice cloning.
    consent_path = None
    if consent_granted and consent_file is None:
        raise AppError("consent_audio_required", "Please record spoken permission to allow voice cloning.", 400)
    if consent_file is not None:
        c_bytes = await consent_file.read()
        check_audio(len(c_bytes))
        consent_path = f"{fid}/memories/{memory_id}/consent-{secrets.token_hex(8)}.webm"
        storage.save(consent_path, c_bytes)

    # Compute loudness peaks best-effort for waveform rendering.
    work_dir = settings.data_dir / "work" / f"mem-{memory_id}"
    work_dir.mkdir(parents=True, exist_ok=True)
    raw = work_dir / f"source.{suffix}"
    wav = work_dir / "converted.wav"
    peaks: list[float] = []
    try:
        raw.write_bytes(audio_bytes)
        try:
            audio_svc.convert_to_wav(raw, wav)
            if audio_svc.duration_ms(wav) > settings.max_audio_seconds * 1000 + 5000:
                raise AppError("audio_too_long", "Please keep recordings under 4 minutes.", 400)
            peaks = audio_svc.compute_peaks(wav, bars=64)
        except AppError:
            raise
        except Exception:
            peaks = [0.3] * 64
    finally:
        raw.unlink(missing_ok=True)
        wav.unlink(missing_ok=True)

    story_id = None
    status = "READY"
    if clean_kind == "adhoori":
        story_id = new_id()
        db.execute(
            """
            insert into stories (id, family_id, photo_id, asker_id, teller_id, question, status, title, created_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (story_id, fid, resolved_photo_id, me["id"], me["id"], title.strip() or "A speaking photo", "RECORDED", title.strip() or None, utcnow()),
        )
        db.execute(
            "insert into audio (id, story_id, kind, language, path, created_at) values (?, ?, ?, ?, ?, ?)",
            (new_id(), story_id, "original", me["language"], audio_path, utcnow()),
        )
        if consent_granted and consent_path:
            db.execute(
                "insert into consents (id, member_id, story_id, granted, audio_path, created_at) values (?, ?, ?, ?, ?, ?)",
                (new_id(), me["id"], story_id, 1, consent_path, utcnow()),
            )
        status = "PROCESSING"
        background.add_task(process_story, story_id)

    pipeline_meta: dict[str, Any] = {
        "audio_path": audio_path,
        "peaks": peaks,
        "consent_granted": bool(consent_granted and consent_path),
    }
    db.execute(
        """
        insert into memories (
          id, family_id, author_id, photo_id, title, kind, visibility, allowed_circles_json,
          story_id, language, status, cloned, pipeline_json, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            memory_id,
            fid,
            me["id"],
            resolved_photo_id,
            title.strip(),
            clean_kind,
            clean_vis,
            dumps(parsed_circles),
            story_id,
            me["language"],
            status,
            0,
            dumps(pipeline_meta),
            utcnow(),
        ),
    )

    if clean_vis == "selected" and parsed_members:
        valid_ids = {r["id"] for r in db.query("select id from members where family_id = ?", (fid,))}
        for mid in parsed_members:
            if mid in valid_ids and mid != me["id"]:
                db.execute(
                    "insert or ignore into memory_visibility (memory_id, member_id) values (?, ?)",
                    (memory_id, mid),
                )

    memory_row = db.one("select * from memories where id = ?", (memory_id,))
    if memory_row:
        for rid in _recipient_ids(memory_row):
            _notify(
                fid,
                rid,
                "memory_shared",
                f"{me['name']} shared a speaking photo",
                title.strip() or "Tap to hear what this photo has to say.",
                f"/memory/{memory_id}",
                actor_id=me["id"],
            )

    return {
        "id": memory_id,
        "status": status,
        "kind": clean_kind,
        "visibility": clean_vis,
        "story_id": story_id,
    }


@router.get("/memories/{memory_id}")
def get_memory(memory_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    memory = _memory_or_403(memory_id, me["id"], family["id"])
    author = db.one("select id, name, relation, language from members where id = ?", (memory["author_id"],))
    photo = db.one("select path from photos where id = ?", (memory["photo_id"],))
    pipeline = loads(memory.get("pipeline_json"), {}) or {}
    heard = db.one(
        "select heard_at from memory_visibility where memory_id = ? and member_id = ?",
        (memory_id, me["id"]),
    )

    audio_url = public_media_url(pipeline["audio_path"]) if pipeline.get("audio_path") else None
    status = memory["status"]
    linked_story = None
    if memory.get("story_id"):
        story = db.one("select * from stories where id = ?", (memory["story_id"],))
        if story:
            status = story["status"]
            audio_map = permitted_audio(story)
            if audio_map.get("part1"):
                audio_url = audio_map["part1"]["url"]
            linked_story = {
                "id": story["id"],
                "status": story["status"],
                "title": story["title"],
                "follow_up": story["follow_up"],
                "suspense": bool(story["suspense"]) if story["suspense"] is not None else None,
                "audio": audio_map,
            }

    return {
        "id": memory["id"],
        "title": memory["title"],
        "kind": memory["kind"],
        "status": status,
        "visibility": memory["visibility"],
        "circles": loads(memory.get("allowed_circles_json"), []) or [],
        "is_author": memory["author_id"] == me["id"],
        "author": author,
        "photo_url": public_media_url(photo["path"]) if photo else None,
        "audio_url": audio_url,
        "peaks": pipeline.get("peaks") or [],
        "language": memory["language"],
        "cloned": bool(memory.get("cloned")),
        "transcript": memory.get("transcript_translated") or memory.get("transcript_original"),
        "transcript_original": memory.get("transcript_original"),
        "heard": bool(heard and heard.get("heard_at")),
        "story": linked_story,
        "created_at": memory["created_at"],
    }


@router.patch("/memories/{memory_id}/visibility")
def update_visibility(memory_id: str, body: VisibilityUpdate, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    memory = db.one("select * from memories where id = ? and family_id = ?", (memory_id, family["id"]))
    if not memory:
        raise AppError("not_found", "Memory not found.", 404)
    if memory["author_id"] != me["id"]:
        raise AppError("forbidden", "Only the author can change visibility.", 403)
    clean_vis = body.visibility if body.visibility in ALLOWED_VISIBILITY else "private"
    clean_circles = [c for c in body.circles if c in ALLOWED_CIRCLES]
    db.execute(
        "update memories set visibility = ?, allowed_circles_json = ? where id = ?",
        (clean_vis, dumps(clean_circles), memory_id),
    )
    if clean_vis == "selected":
        db.execute("delete from memory_visibility where memory_id = ? and heard_at is null", (memory_id,))
        valid_ids = {r["id"] for r in db.query("select id from members where family_id = ?", (family["id"],))}
        for mid in body.member_ids:
            if mid in valid_ids and mid != me["id"]:
                db.execute(
                    "insert or ignore into memory_visibility (memory_id, member_id) values (?, ?)",
                    (memory_id, mid),
                )
    return {"ok": True, "visibility": clean_vis, "circles": clean_circles}


@router.post("/memories/{memory_id}/heard")
def mark_heard(memory_id: str, auth: dict = Depends(require_member)):
    family = auth["family"]
    me = auth["member"]
    _memory_or_403(memory_id, me["id"], family["id"])
    db = get_db()
    existing = db.one(
        "select memory_id from memory_visibility where memory_id = ? and member_id = ?",
        (memory_id, me["id"]),
    )
    if existing:
        db.execute(
            "update memory_visibility set heard_at = ? where memory_id = ? and member_id = ?",
            (utcnow(), memory_id, me["id"]),
        )
    else:
        db.execute(
            "insert into memory_visibility (memory_id, member_id, heard_at) values (?, ?, ?)",
            (memory_id, me["id"], utcnow()),
        )
    return {"ok": True}


@router.delete("/memories/{memory_id}")
def delete_memory(memory_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    memory = db.one("select * from memories where id = ? and family_id = ?", (memory_id, family["id"]))
    if not memory:
        raise AppError("not_found", "Memory not found.", 404)
    if memory["author_id"] != me["id"]:
        raise AppError("forbidden", "Only the author can delete this memory.", 403)
    get_storage().delete_prefix(f"{family['id']}/memories/{memory_id}")
    db.execute("delete from replies where target_type = 'memory' and target_id = ?", (memory_id,))
    db.execute("delete from share_links where memory_id = ?", (memory_id,))
    db.execute("delete from memory_visibility where memory_id = ?", (memory_id,))
    db.execute("delete from memories where id = ?", (memory_id,))
    return {"ok": True}


def _list_replies(target_type: str, target_id: str, family_id: str) -> list[dict]:
    db = get_db()
    members = db.query("select id, name from members where family_id = ?", (family_id,))
    names = {m["id"]: m["name"] for m in members}
    rows = db.query(
        "select * from replies where target_type = ? and target_id = ? order by created_at asc",
        (target_type, target_id),
    )
    out = []
    for r in rows:
        out.append(
            {
                "id": r["id"],
                "kind": r["kind"],
                "author_id": r["author_id"],
                "author_name": names.get(r["author_id"], "Family"),
                "text_content": r["text_content"],
                "reaction": r["reaction"],
                "audio_url": public_media_url(r["audio_path"]) if r.get("audio_path") else None,
                "created_at": r["created_at"],
            }
        )
    return out


async def _create_reply(
    target_type: str,
    target_id: str,
    owner_id: str,
    auth: dict,
    kind: str,
    text_content: str,
    reaction: str,
    audio_file: UploadFile | None,
) -> dict:
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    audio_path = None
    if kind == "voice":
        if audio_file is None:
            raise AppError("missing_audio", "Please record a voice reply.", 400)
        data = await audio_file.read()
        check_audio(len(data))
        audio_path = f"{family['id']}/replies/{target_id}/{secrets.token_hex(8)}.webm"
        get_storage().save(audio_path, data)
    elif kind == "reaction":
        if reaction not in ALLOWED_REACTIONS:
            raise AppError("invalid_reaction", "Pick one of the supported reactions.", 400)
    elif kind == "text":
        if not text_content.strip():
            raise AppError("empty_reply", "Write a short message before sending.", 400)
    else:
        raise AppError("invalid_kind", "Reply kind must be voice, text, or reaction.", 400)

    reply_id = new_id()
    db.execute(
        """
        insert into replies (id, family_id, target_type, target_id, author_id, kind, text_content, reaction, audio_path, language, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            reply_id,
            family["id"],
            target_type,
            target_id,
            me["id"],
            kind,
            text_content.strip() or None,
            reaction or None,
            audio_path,
            me["language"],
            utcnow(),
        ),
    )
    route = f"/memory/{target_id}" if target_type == "memory" else f"/story/{target_id}"
    summary = reaction if kind == "reaction" else (text_content.strip()[:80] if kind == "text" else "Sent a voice reply")
    _notify(
        family["id"],
        owner_id,
        "reply_received",
        f"{me['name']} replied",
        summary,
        route,
        actor_id=me["id"],
    )
    return {"id": reply_id, "ok": True}


@router.get("/memories/{memory_id}/replies")
def get_memory_replies(memory_id: str, auth: dict = Depends(require_member)):
    _memory_or_403(memory_id, auth["member"]["id"], auth["family"]["id"])
    return {"replies": _list_replies("memory", memory_id, auth["family"]["id"])}


@router.post("/memories/{memory_id}/replies")
async def add_memory_reply(
    memory_id: str,
    kind: str = Form(...),
    text_content: str = Form(default=""),
    reaction: str = Form(default=""),
    file: UploadFile | None = File(default=None),
    auth: dict = Depends(require_member),
):
    memory = _memory_or_403(memory_id, auth["member"]["id"], auth["family"]["id"])
    return await _create_reply("memory", memory_id, memory["author_id"], auth, kind, text_content, reaction, file)


@router.get("/stories/{story_id}/replies")
def get_story_replies(story_id: str, auth: dict = Depends(require_member)):
    story = get_db().one("select id from stories where id = ? and family_id = ?", (story_id, auth["family"]["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    return {"replies": _list_replies("story", story_id, auth["family"]["id"])}


@router.post("/stories/{story_id}/replies")
async def add_story_reply(
    story_id: str,
    kind: str = Form(...),
    text_content: str = Form(default=""),
    reaction: str = Form(default=""),
    file: UploadFile | None = File(default=None),
    auth: dict = Depends(require_member),
):
    story = get_db().one("select * from stories where id = ? and family_id = ?", (story_id, auth["family"]["id"]))
    if not story:
        raise AppError("not_found", "Story not found.", 404)
    owner = story["teller_id"] if auth["member"]["id"] == story["asker_id"] else story["asker_id"]
    return await _create_reply("story", story_id, owner, auth, kind, text_content, reaction, file)


@router.get("/notifications")
def list_notifications(auth: dict = Depends(require_member)):
    rows = get_db().query(
        """
        select id, kind, title, body, target_route, actor_id, read_at, created_at
        from notifications
        where member_id = ?
        order by created_at desc
        limit 60
        """,
        (auth["member"]["id"],),
    )
    unread = sum(1 for r in rows if not r.get("read_at"))
    return {"notifications": rows, "unread": unread}


@router.post("/notifications/{notif_id}/read")
def read_notification(notif_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    row = db.one("select id from notifications where id = ? and member_id = ?", (notif_id, auth["member"]["id"]))
    if not row:
        raise AppError("not_found", "Notification not found.", 404)
    db.execute("update notifications set read_at = ? where id = ?", (utcnow(), notif_id))
    return {"ok": True}


@router.post("/notifications/read-all")
def read_all_notifications(auth: dict = Depends(require_member)):
    get_db().execute(
        "update notifications set read_at = ? where member_id = ? and read_at is null",
        (utcnow(), auth["member"]["id"]),
    )
    return {"ok": True}
