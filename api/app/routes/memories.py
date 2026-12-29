from __future__ import annotations

import asyncio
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
from app.services import sarvam
from app.services.budget import named_lock
from app.services.pipeline import permitted_audio, process_story
from app.storage import check_audio, check_image, get_storage, safe_audio_ext

router = APIRouter()

ALLOWED_VISIBILITY = {"private", "circle", "selected", "all"}
ALLOWED_CIRCLES = {"family", "friends", "others"}
ALLOWED_REACTIONS = {"♥", "🥹", "🙏", "😂", "✨", "📸"}


def _base_lang(code: str | None) -> str:
    return (code or "hi-IN").split("-", 1)[0].strip().lower()


def _room_key(a: str, b: str) -> str:
    left, right = sorted([a, b])
    return f"{left}__{right}"


def _member_has_voice_consent(member_id: str) -> bool:
    row = get_db().one(
        "select 1 as ok from consents where member_id = ? and granted = 1 and revoked_at is null limit 1",
        (member_id,),
    )
    return bool(row)


class ReplyTranslateRequest(BaseModel):
    language: str | None = None
    mode: str = "voice"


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
    audio: UploadFile | None = File(default=None),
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
        ct = (photo.content_type or "").split(";", 1)[0].strip().lower()
        ext = "jpg"
        if ct in {"image/png", "image/x-png"}:
            ext = "png"
        elif ct == "image/webp":
            ext = "webp"
        elif ct == "image/avif":
            ext = "avif"
        elif ct in {"image/heic", "image/heif"}:
            ext = "heic"
        p_path = f"{fid}/photos/{resolved_photo_id}.{ext}"
        await asyncio.to_thread(storage.save, p_path, img_bytes)
        db.execute(
            "insert into photos (id, family_id, path, created_at) values (?, ?, ?, ?)",
            (resolved_photo_id, fid, p_path, utcnow()),
        )
    else:
        existing_photo = db.one("select id from photos where id = ? and family_id = ?", (resolved_photo_id, fid))
        if not existing_photo:
            raise AppError("not_found", "Photo not found.", 404)

    memory_id = new_id()
    audio_path: str | None = None
    peaks: list[float] = []

    if audio is None and clean_kind == "adhoori":
        raise AppError("missing_audio", "Please record your voice to create an Adhoori story.", 400)

    if audio is not None:
        audio_bytes = await audio.read()
        check_audio(len(audio_bytes))
        suffix = safe_audio_ext(audio.filename)
        audio_path = f"{fid}/memories/{memory_id}/voice-{secrets.token_hex(8)}.{suffix}"
        await asyncio.to_thread(storage.save, audio_path, audio_bytes)

        # Compute loudness peaks best-effort for waveform rendering.
        work_dir = settings.data_dir / "work" / f"mem-{memory_id}"
        work_dir.mkdir(parents=True, exist_ok=True)
        raw = work_dir / f"source.{suffix}"
        wav = work_dir / "converted.wav"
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

    # Optional spoken consent for future translation/voice cloning.
    consent_path = None
    if consent_granted and consent_file is None:
        raise AppError("consent_audio_required", "Please record spoken permission to allow voice cloning.", 400)
    if consent_file is not None:
        c_bytes = await consent_file.read()
        check_audio(len(c_bytes))
        consent_path = f"{fid}/memories/{memory_id}/consent-{secrets.token_hex(8)}.webm"
        await asyncio.to_thread(storage.save, consent_path, c_bytes)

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

    tr_rows = db.query(
        "select language, translated_text, audio_path, peaks_json, cloned, note from memory_translations where memory_id = ?",
        (memory_id,),
    )
    translations = [
        {
            "language": tr["language"],
            "text": tr["translated_text"],
            "audio_url": public_media_url(tr["audio_path"]) if tr.get("audio_path") else None,
            "peaks": loads(tr["peaks_json"], []) or [],
            "cloned": bool(tr.get("cloned")),
            "note": tr.get("note"),
        }
        for tr in tr_rows
    ]
    author_has_voice_id = bool(author and db.one("select voice_id from members where id = ? and voice_id is not null and voice_id != ''", (author["id"],)))
    has_consent = bool(pipeline.get("consent_granted") or (author and _member_has_voice_consent(author["id"])))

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
        "translations": translations,
        "can_translate_in_voice": bool(has_consent and (author_has_voice_id or pipeline.get("consent_granted"))),
        "heard": bool(heard and heard.get("heard_at")),
        "story": linked_story,
        "created_at": memory["created_at"],
    }


@router.post("/memories/{memory_id}/translate")
def translate_memory(memory_id: str, body: ReplyTranslateRequest | None = None, auth: dict = Depends(require_member)):
    """On-demand, permanently cached multi-language translation for a speaking photo.

    Cost-optimized:
    - Same base language -> original audio directly (zero API calls).
    - Cached in memory_translations -> instant replay (zero API calls).
    - Transcript cached on memories.transcript_original -> 2nd/3rd languages skip STT.
    - Reuses member's saved voice_id; only clones with active recorded consent.
    - For locked Adhoori stories, translates only the permitted Part 1 audio (never leaks Part 2).
    """
    db = get_db()
    storage = get_storage()
    settings = get_settings()
    family = auth["family"]
    me = auth["member"]

    memory = _memory_or_403(memory_id, me["id"], family["id"])
    pipeline = loads(memory.get("pipeline_json"), {}) or {}
    src_lang = memory.get("language") or "hi-IN"
    target_lang = (body.language if body and body.language else me["language"]) or "hi-IN"
    req_mode = (body.mode if body else "voice") or "voice"
    want_voice = req_mode != "text"
    want_narrate = req_mode == "narrate"

    # Determine the safe audio source path (respecting Part 2 privacy lock for Adhoori memories).
    source_audio_path = pipeline.get("audio_path")
    if memory.get("kind") == "adhoori" and memory.get("story_id"):
        story = db.one("select * from stories where id = ?", (memory["story_id"],))
        if story and story["status"] != "COMPLETE":
            p1 = db.one(
                "select path from audio where story_id = ? and kind = 'part1_original' order by created_at desc limit 1",
                (story["id"],),
            )
            if p1 and p1.get("path"):
                source_audio_path = p1["path"]

    if not source_audio_path:
        raise AppError("missing_audio", "Audio is not ready for this memory yet.", 404)

    # Zero-cost fast path 1: same language.
    if _base_lang(src_lang) == _base_lang(target_lang):
        return {
            "skipped": True,
            "reason": "same_language",
            "language": src_lang,
            "text": memory.get("transcript_original"),
            "audio_url": public_media_url(source_audio_path),
            "peaks": pipeline.get("peaks") or [],
            "cloned": False,
        }

    # Zero-cost fast path 2: cached translation.
    cached = db.one(
        "select language, translated_text, audio_path, peaks_json, cloned, note from memory_translations where memory_id = ? and language = ?",
        (memory_id, target_lang),
    )
    if cached and (
        not want_voice
        or cached.get("audio_path")
        or (not want_narrate and cached.get("note"))
    ):
        return {
            "language": cached["language"],
            "text": cached["translated_text"],
            "audio_url": public_media_url(cached["audio_path"]) if cached.get("audio_path") else None,
            "peaks": loads(cached["peaks_json"], []) or [],
            "cloned": bool(cached.get("cloned")),
            "note": cached.get("note"),
            "cached": True,
        }

    with named_lock(f"mem-tr:{memory_id}:{target_lang}") as acquired:
        if not acquired:
            raise AppError("busy", "Translation is already running. Please wait a moment.", 409)

        work_dir = settings.data_dir / "work" / f"mem-tr-{memory_id}-{target_lang}"
        work_dir.mkdir(parents=True, exist_ok=True)
        raw_path = work_dir / "source.audio"
        wav_path = work_dir / "source.wav"
        clip_path = work_dir / "clone_clip.wav"
        out_wav = work_dir / "translated.wav"
        try:
            member_names = [m["name"] for m in db.query("select name from members where family_id = ?", (family["id"],))]

            # Step 1: transcribe once and store on memories.transcript_original
            transcript = (memory.get("transcript_original") or "").strip()
            if not transcript:
                raw_path.write_bytes(storage.read(source_audio_path))
                try:
                    audio_svc.convert_to_wav(raw_path, wav_path)
                    stt_input = wav_path
                except Exception:
                    stt_input = raw_path
                stt = sarvam.transcribe_wav(
                    stt_input,
                    language=src_lang,
                    mode="codemix",
                    keyterms=member_names,
                    family_id=family["id"],
                )
                transcript = (stt.get("transcript") or "").strip()
                if not transcript:
                    raise AppError("empty_transcript", "Could not hear clear speech in this memory.", 422)
                db.execute("update memories set transcript_original = ? where id = ?", (transcript, memory_id))

            # Step 2: translate text once, preserving family names
            translated_text = sarvam.translate_text(
                transcript,
                source=src_lang,
                target=target_lang,
                names=member_names,
                family_id=family["id"],
            ).strip()

            # Step 3: optionally clone voice ONLY with active recorded consent
            audio_path = None
            peaks: list[float] = []
            cloned = False
            note: str | None = None

            if want_voice:
                author = db.one("select id, name, voice_id from members where id = ?", (memory["author_id"],))
                has_consent = bool(pipeline.get("consent_granted") or _member_has_voice_consent(memory["author_id"]))
                voice_id = author.get("voice_id") if author else None
                if not has_consent:
                    if want_narrate:
                        try:
                            sarvam.speak_narration(translated_text, target_lang, out_wav, family_id=family["id"])
                            audio_path = f"{family['id']}/memories/{memory_id}/nar-{target_lang}-{secrets.token_hex(4)}.wav"
                            storage.save(audio_path, out_wav.read_bytes())
                            try:
                                peaks = audio_svc.compute_peaks(out_wav, bars=64)
                            except Exception:
                                peaks = [0.3] * 64
                            note = "Translated narration · Sarvam Bulbul (original voice one tap away)."
                        except Exception:
                            note = "Translated text ready (audio narration unavailable right now)."
                    else:
                        note = "Original voice kept (speaker did not grant voice-cloning permission). Showing translated text."
                else:
                    if not voice_id:
                        try:
                            if not wav_path.exists():
                                raw_path.write_bytes(storage.read(source_audio_path))
                                audio_svc.convert_to_wav(raw_path, wav_path)
                            audio_svc.select_best_clone_clip(wav_path, clip_path)
                            voice_id = sarvam.create_voice(
                                clip_path,
                                name=f"{(author or {}).get('name', 'Member')}-{memory['author_id'][:6]}",
                                language=src_lang,
                                family_id=family["id"],
                            )
                            db.execute("update members set voice_id = ? where id = ?", (voice_id, memory["author_id"]))
                        except Exception:
                            voice_id = None
                    if voice_id:
                        try:
                            sarvam.clone_speech(voice_id, translated_text, target_lang, out_wav, family_id=family["id"])
                            audio_path = f"{family['id']}/memories/{memory_id}/tr-{target_lang}-{secrets.token_hex(4)}.wav"
                            storage.save(audio_path, out_wav.read_bytes())
                            try:
                                peaks = audio_svc.compute_peaks(out_wav, bars=64)
                            except Exception:
                                peaks = [0.3] * 64
                            cloned = True
                        except Exception:
                            if want_narrate:
                                try:
                                    sarvam.speak_narration(translated_text, target_lang, out_wav, family_id=family["id"])
                                    audio_path = f"{family['id']}/memories/{memory_id}/nar-{target_lang}-{secrets.token_hex(4)}.wav"
                                    storage.save(audio_path, out_wav.read_bytes())
                                    peaks = audio_svc.compute_peaks(out_wav, bars=64)
                                    note = "Translated narration · Sarvam Bulbul (voice clone temporarily busy)."
                                except Exception:
                                    note = "Translated voice unavailable right now. Showing translated text and original audio."
                            else:
                                note = "Translated voice unavailable right now. Showing translated text and original audio."
                    elif want_narrate:
                        try:
                            sarvam.speak_narration(translated_text, target_lang, out_wav, family_id=family["id"])
                            audio_path = f"{family['id']}/memories/{memory_id}/nar-{target_lang}-{secrets.token_hex(4)}.wav"
                            storage.save(audio_path, out_wav.read_bytes())
                            peaks = audio_svc.compute_peaks(out_wav, bars=64)
                            note = "Translated narration · Sarvam Bulbul (original voice one tap away)."
                        except Exception:
                            note = "Could not build voice profile from this clip. Showing translated text and original audio."
                    else:
                        note = "Could not build voice profile from this clip. Showing translated text and original audio."

            db.execute(
                """
                insert or replace into memory_translations
                  (memory_id, language, translated_text, audio_path, peaks_json, cloned, note, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (memory_id, target_lang, translated_text, audio_path, dumps(peaks), 1 if cloned else 0, note, utcnow()),
            )
            return {
                "language": target_lang,
                "text": translated_text,
                "transcript": transcript,
                "audio_url": public_media_url(audio_path) if audio_path else None,
                "peaks": peaks,
                "cloned": cloned,
                "note": note,
                "cached": False,
            }
        finally:
            raw_path.unlink(missing_ok=True)
            wav_path.unlink(missing_ok=True)
            clip_path.unlink(missing_ok=True)
            out_wav.unlink(missing_ok=True)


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
    get_storage().delete_prefix(f"{family['id']}/replies/{memory_id}")
    reply_rows = db.query("select id from replies where target_type = 'memory' and target_id = ?", (memory_id,))
    for rr in reply_rows:
        db.execute("delete from reply_translations where reply_id = ?", (rr["id"],))
        db.execute("delete from reply_meta where reply_id = ?", (rr["id"],))
    db.execute("delete from memory_translations where memory_id = ?", (memory_id,))
    db.execute("delete from replies where target_type = 'memory' and target_id = ?", (memory_id,))
    db.execute("delete from share_links where memory_id = ?", (memory_id,))
    db.execute("delete from memory_visibility where memory_id = ?", (memory_id,))
    db.execute("delete from memories where id = ?", (memory_id,))
    return {"ok": True}


def _serialize_reply(r: dict, names: dict[str, str], viewer_lang: str, consent_cache: dict[str, bool]) -> dict:
    db = get_db()
    meta = db.one("select peaks_json, duration_ms, transcript from reply_meta where reply_id = ?", (r["id"],))
    peaks = loads(meta["peaks_json"], []) if meta else []
    duration_ms = int(meta["duration_ms"] or 0) if meta else 0
    transcript = meta["transcript"] if meta else None

    src_lang = r.get("language") or "hi-IN"
    same_lang = _base_lang(src_lang) == _base_lang(viewer_lang)

    author_id = r["author_id"]
    if author_id not in consent_cache:
        member_row = db.one("select voice_id from members where id = ?", (author_id,))
        has_voice_id = bool(member_row and member_row.get("voice_id"))
        consent_cache[author_id] = bool(has_voice_id and _member_has_voice_consent(author_id))

    tr_row = db.one(
        "select language, translated_text, audio_path, peaks_json, cloned, note from reply_translations where reply_id = ? and language = ?",
        (r["id"], viewer_lang),
    )
    translated = None
    if tr_row:
        translated = {
            "language": tr_row["language"],
            "text": tr_row["translated_text"],
            "audio_url": public_media_url(tr_row["audio_path"]) if tr_row.get("audio_path") else None,
            "peaks": loads(tr_row["peaks_json"], []) or [],
            "cloned": bool(tr_row.get("cloned")),
            "note": tr_row.get("note"),
        }

    return {
        "id": r["id"],
        "kind": r["kind"],
        "author_id": author_id,
        "author_name": names.get(author_id, "Family"),
        "text_content": r["text_content"],
        "reaction": r["reaction"],
        "audio_url": public_media_url(r["audio_path"]) if r.get("audio_path") else None,
        "peaks": peaks if isinstance(peaks, list) else [],
        "duration_ms": duration_ms,
        "language": src_lang,
        "same_language": same_lang,
        "transcript": transcript,
        "translated": translated,
        "can_translate_in_voice": bool(r["kind"] == "voice" and not same_lang and consent_cache[author_id]),
        "created_at": r["created_at"],
    }


def _list_replies(target_type: str, target_id: str, family_id: str, viewer_lang: str = "hi-IN") -> list[dict]:
    db = get_db()
    members = db.query("select id, name from members where family_id = ?", (family_id,))
    names = {m["id"]: m["name"] for m in members}
    rows = db.query(
        "select * from replies where target_type = ? and target_id = ? order by created_at asc",
        (target_type, target_id),
    )
    consent_cache: dict[str, bool] = {}
    return [_serialize_reply(r, names, viewer_lang, consent_cache) for r in rows]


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
    settings = get_settings()
    family = auth["family"]
    me = auth["member"]
    audio_path = None
    peaks: list[float] = []
    duration_ms = 0
    reply_id = new_id()

    if kind == "voice":
        if audio_file is None:
            raise AppError("missing_audio", "Please record a voice reply.", 400)
        data = await audio_file.read()
        check_audio(len(data))
        suffix = safe_audio_ext(audio_file.filename)

        # Compute real duration and 64-bar waveform locally (zero AI cost).
        work_dir = settings.data_dir / "work" / f"reply-{reply_id}"
        work_dir.mkdir(parents=True, exist_ok=True)
        raw = work_dir / f"source.{suffix}"
        wav = work_dir / "converted.wav"
        try:
            raw.write_bytes(data)
            try:
                audio_svc.convert_to_wav(raw, wav)
                duration_ms = int(audio_svc.duration_ms(wav))
                if duration_ms > (settings.max_short_audio_seconds + 5) * 1000:
                    raise AppError(
                        "audio_too_long",
                        f"Please keep voice replies under {settings.max_short_audio_seconds} seconds.",
                        400,
                    )
                peaks = audio_svc.compute_peaks(wav, bars=64)
            except AppError:
                raise
            except Exception:
                peaks = [0.28] * 64
        finally:
            raw.unlink(missing_ok=True)
            wav.unlink(missing_ok=True)

        audio_path = f"{family['id']}/replies/{target_id}/{secrets.token_hex(8)}.{suffix}"
        await asyncio.to_thread(get_storage().save, audio_path, data)
    elif kind == "reaction":
        if reaction not in ALLOWED_REACTIONS:
            raise AppError("invalid_reaction", "Pick one of the supported reactions.", 400)
    elif kind == "text":
        if not text_content.strip():
            raise AppError("empty_reply", "Write a short message before sending.", 400)
    else:
        raise AppError("invalid_kind", "Reply kind must be voice, text, or reaction.", 400)

    now = utcnow()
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
            now,
        ),
    )
    if kind == "voice":
        db.execute(
            "insert or replace into reply_meta (reply_id, peaks_json, duration_ms, transcript, created_at) values (?, ?, ?, ?, ?)",
            (reply_id, dumps(peaks), duration_ms, None, now),
        )

    if target_type == "memory":
        route = f"/memory/{target_id}"
    elif target_type == "story":
        route = f"/story/{target_id}"
    else:
        route = f"/aangan/{me['id']}"
    summary = reaction if kind == "reaction" else (text_content.strip()[:80] if kind == "text" else "Sent a voice note")
    _notify(
        family["id"],
        owner_id,
        "reply_received",
        f"{me['name']} replied",
        summary,
        route,
        actor_id=me["id"],
    )
    return {"id": reply_id, "ok": True, "duration_ms": duration_ms, "peaks": peaks}


@router.get("/memories/{memory_id}/replies")
def get_memory_replies(memory_id: str, auth: dict = Depends(require_member)):
    _memory_or_403(memory_id, auth["member"]["id"], auth["family"]["id"])
    return {"replies": _list_replies("memory", memory_id, auth["family"]["id"], auth["member"]["language"])}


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
    return {"replies": _list_replies("story", story_id, auth["family"]["id"], auth["member"]["language"])}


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


@router.get("/aangan/rooms/{member_id}/replies")
def get_room_replies(member_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    if member_id == me["id"]:
        raise AppError("invalid_target", "Cannot open a voice thread with yourself.", 400)
    person = db.one("select id from members where id = ? and family_id = ?", (member_id, family["id"]))
    if not person:
        raise AppError("not_found", "Person not found in your Aangan.", 404)
    key = _room_key(me["id"], member_id)
    return {"replies": _list_replies("room", key, family["id"], me["language"])}


@router.post("/aangan/rooms/{member_id}/replies")
async def add_room_reply(
    member_id: str,
    kind: str = Form(...),
    text_content: str = Form(default=""),
    reaction: str = Form(default=""),
    file: UploadFile | None = File(default=None),
    auth: dict = Depends(require_member),
):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    if member_id == me["id"]:
        raise AppError("invalid_target", "Cannot send a voice note to yourself.", 400)
    person = db.one("select id from members where id = ? and family_id = ?", (member_id, family["id"]))
    if not person:
        raise AppError("not_found", "Person not found in your Aangan.", 404)
    key = _room_key(me["id"], member_id)
    return await _create_reply("room", key, member_id, auth, kind, text_content, reaction, file)


@router.post("/replies/{reply_id}/translate")
def translate_reply(reply_id: str, body: ReplyTranslateRequest | None = None, auth: dict = Depends(require_member)):
    """On-demand, permanently cached voice/text translation for a real human voice reply.

    Lowest possible API cost:
    - Same base language -> returns original audio directly (zero API calls).
    - Cache hit in reply_translations -> returns saved audio/text immediately (zero API calls).
    - Transcript cached in reply_meta -> translating into another language skips STT.
    - Reuses member's existing voice_id (zero create_voice cost) and ONLY clones with active consent.
    - Never fabricates or chats as the speaker.
    """
    db = get_db()
    storage = get_storage()
    settings = get_settings()
    family = auth["family"]
    me = auth["member"]

    reply = db.one("select * from replies where id = ? and family_id = ?", (reply_id, family["id"]))
    if not reply:
        raise AppError("not_found", "Reply not found.", 404)
    if reply["kind"] != "voice" or not reply.get("audio_path"):
        raise AppError("not_voice", "Only voice replies can be translated here.", 400)

    # Server-side permission check for the reply's parent target.
    t_type = reply["target_type"]
    t_id = reply["target_id"]
    if t_type == "memory":
        _memory_or_403(t_id, me["id"], family["id"])
    elif t_type == "story":
        story = db.one("select id from stories where id = ? and family_id = ?", (t_id, family["id"]))
        if not story:
            raise AppError("forbidden", "You do not have access to this reply.", 403)
    elif t_type == "room":
        if me["id"] not in set(t_id.split("__")):
            raise AppError("forbidden", "You do not have access to this conversation.", 403)
    else:
        raise AppError("forbidden", "Unsupported reply target.", 403)

    src_lang = reply.get("language") or "hi-IN"
    target_lang = (body.language if body and body.language else me["language"]) or "hi-IN"
    r_mode = (body.mode if body else "voice") or "voice"
    want_voice = r_mode != "text"
    want_narrate = r_mode == "narrate"

    # Zero-cost fast path 1: same language.
    if _base_lang(src_lang) == _base_lang(target_lang):
        return {
            "skipped": True,
            "reason": "same_language",
            "audio_url": public_media_url(reply["audio_path"]),
            "cloned": False,
        }

    # Zero-cost fast path 2: cached translation for this target language.
    cached = db.one(
        "select language, translated_text, audio_path, peaks_json, cloned, note from reply_translations where reply_id = ? and language = ?",
        (reply_id, target_lang),
    )
    if cached and (
        not want_voice
        or cached.get("audio_path")
        or (not want_narrate and cached.get("note"))
    ):
        return {
            "language": cached["language"],
            "text": cached["translated_text"],
            "audio_url": public_media_url(cached["audio_path"]) if cached.get("audio_path") else None,
            "peaks": loads(cached["peaks_json"], []) or [],
            "cloned": bool(cached.get("cloned")),
            "note": cached.get("note"),
            "cached": True,
        }

    # Concurrency guard prevents accidental double-billing on rapid taps.
    with named_lock(f"reply-tr:{reply_id}:{target_lang}") as acquired:
        if not acquired:
            raise AppError("busy", "Translation is already in progress. Please wait a moment.", 409)

        work_dir = settings.data_dir / "work" / f"reply-tr-{reply_id}-{target_lang}"
        work_dir.mkdir(parents=True, exist_ok=True)
        raw_path = work_dir / "source.webm"
        wav_path = work_dir / "source.wav"
        out_wav = work_dir / "translated.wav"
        try:
            # Step 1: reuse cached transcript if already transcribed for another language.
            meta = db.one("select transcript from reply_meta where reply_id = ?", (reply_id,))
            transcript = (meta["transcript"] if meta else None) or ""
            if not transcript.strip():
                audio_bytes = storage.read(reply["audio_path"])
                raw_path.write_bytes(audio_bytes)
                try:
                    audio_svc.convert_to_wav(raw_path, wav_path)
                    stt_input = wav_path
                except Exception:
                    stt_input = raw_path
                member_names = [m["name"] for m in db.query("select name from members where family_id = ?", (family["id"],))]
                stt = sarvam.transcribe_wav(
                    stt_input,
                    language=src_lang,
                    mode="codemix",
                    keyterms=member_names,
                    family_id=family["id"],
                )
                transcript = (stt.get("transcript") or "").strip()
                if not transcript:
                    raise AppError("empty_transcript", "Could not hear clear speech in this voice note.", 422)
                if meta:
                    db.execute("update reply_meta set transcript = ? where reply_id = ?", (transcript, reply_id))
                else:
                    db.execute(
                        "insert into reply_meta (reply_id, peaks_json, duration_ms, transcript, created_at) values (?, ?, ?, ?, ?)",
                        (reply_id, "[]", 0, transcript, utcnow()),
                    )

            # Step 2: translate text once and keep family names intact.
            member_names = [m["name"] for m in db.query("select name from members where family_id = ?", (family["id"],))]
            translated_text = sarvam.translate_text(
                transcript,
                source=src_lang,
                target=target_lang,
                names=member_names,
                family_id=family["id"],
            ).strip()

            # Step 3: optionally synthesize ONLY with active recorded consent & saved voice_id.
            audio_path = None
            peaks: list[float] = []
            cloned = False
            note: str | None = None

            if want_voice:
                author = db.one("select id, name, voice_id from members where id = ?", (reply["author_id"],))
                has_consent = _member_has_voice_consent(reply["author_id"])
                voice_id = author.get("voice_id") if author else None
                if not has_consent or not voice_id:
                    if want_narrate:
                        try:
                            sarvam.speak_narration(translated_text, target_lang, out_wav, family_id=family["id"])
                            out_bytes = out_wav.read_bytes()
                            audio_path = f"{family['id']}/replies/{t_id}/nar-{reply_id}-{target_lang}-{secrets.token_hex(4)}.wav"
                            storage.save(audio_path, out_bytes)
                            try:
                                peaks = audio_svc.compute_peaks(out_wav, bars=64)
                            except Exception:
                                peaks = [0.3] * 64
                            note = "Translated narration · Sarvam Bulbul (original voice one tap away)."
                        except Exception:
                            note = "Translated text ready (audio narration unavailable right now)."
                    elif not has_consent:
                        note = "Original voice kept (speaker has not given voice-cloning permission). Showing translated text."
                    else:
                        note = "No saved voice profile yet for this speaker. Showing translated text and original audio."
                else:
                    try:
                        sarvam.clone_speech(voice_id, translated_text, target_lang, out_wav, family_id=family["id"])
                        out_bytes = out_wav.read_bytes()
                        audio_path = f"{family['id']}/replies/{t_id}/tr-{reply_id}-{target_lang}-{secrets.token_hex(4)}.wav"
                        storage.save(audio_path, out_bytes)
                        try:
                            peaks = audio_svc.compute_peaks(out_wav, bars=64)
                        except Exception:
                            peaks = [0.3] * 64
                        cloned = True
                    except Exception:
                        if want_narrate:
                            try:
                                sarvam.speak_narration(translated_text, target_lang, out_wav, family_id=family["id"])
                                out_bytes = out_wav.read_bytes()
                                audio_path = f"{family['id']}/replies/{t_id}/nar-{reply_id}-{target_lang}-{secrets.token_hex(4)}.wav"
                                storage.save(audio_path, out_bytes)
                                peaks = audio_svc.compute_peaks(out_wav, bars=64)
                                note = "Translated narration · Sarvam Bulbul (original voice one tap away)."
                            except Exception:
                                note = "Translated voice unavailable right now. Showing translated text and original audio."
                        else:
                            note = "Translated voice unavailable right now. Showing translated text and original audio."

            db.execute(
                """
                insert or replace into reply_translations
                  (reply_id, language, translated_text, audio_path, peaks_json, cloned, note, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (reply_id, target_lang, translated_text, audio_path, dumps(peaks), 1 if cloned else 0, note, utcnow()),
            )

            return {
                "language": target_lang,
                "text": translated_text,
                "transcript": transcript,
                "audio_url": public_media_url(audio_path) if audio_path else None,
                "peaks": peaks,
                "cloned": cloned,
                "note": note,
                "cached": False,
            }
        finally:
            raw_path.unlink(missing_ok=True)
            wav_path.unlink(missing_ok=True)
            out_wav.unlink(missing_ok=True)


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
