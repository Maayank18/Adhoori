from __future__ import annotations

import asyncio
import secrets
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, UploadFile
from pydantic import BaseModel

from app.auth import require_member
from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.security import public_media_url
from app.services import audio as audio_svc
from app.services import sarvam
from app.services.budget import named_lock
from app.storage import check_image, get_storage

router = APIRouter()

VALID_DOC_KINDS = {"letter", "wedding_card", "album_page", "postcard", "other"}


class HeirloomLangRequest(BaseModel):
    language: str = "en-IN"


def _serialize_heirloom(row: dict, my_id: str) -> dict:
    translations = loads(row.get("translations_json"), {}) or {}
    narrations = loads(row.get("narrations_json"), {}) or {}
    signed_narrations = {}
    for lang, meta in narrations.items():
        if isinstance(meta, dict) and meta.get("path"):
            signed_narrations[lang] = {
                "audio_url": public_media_url(meta["path"]),
                "peaks": meta.get("peaks") or [],
            }
    prism = loads(row.get("prism_json"), {}) or {}
    return {
        "id": row["id"],
        "title": row["title"],
        "doc_kind": row["doc_kind"],
        "source_language": row["source_language"],
        "year_label": row["year_label"],
        "status": row["status"],
        "extracted_text": row.get("extracted_text"),
        "translations": translations,
        "narrations": signed_narrations,
        "prism": prism,
        "error": row.get("error"),
        "photo_url": public_media_url(row["photo_path"]) if row.get("photo_path") else None,
        "is_author": row["author_id"] == my_id,
        "created_at": row["created_at"],
    }


def _process_heirloom_scan(heirloom_id: str) -> None:
    with named_lock(f"heirloom:{heirloom_id}") as acquired:
        if not acquired:
            return
        db = get_db()
        storage = get_storage()
        settings = get_settings()
        row = db.one("select * from heirlooms where id = ?", (heirloom_id,))
        if not row:
            return
        work_dir = settings.data_dir / "work" / f"heirloom-{heirloom_id}"
        work_dir.mkdir(parents=True, exist_ok=True)
        ext = Path(row["photo_path"]).suffix or ".jpg"
        tmp_img = work_dir / f"scan{ext}"
        try:
            tmp_img.write_bytes(storage.read(row["photo_path"]))
            res = sarvam.extract_document_text(
                tmp_img,
                language=row["source_language"],
                family_id=row["family_id"],
            )
            extracted = res["text"]
            prism = {}
            try:
                prism = sarvam.classify_heirloom(extracted, family_id=row["family_id"])
            except Exception:
                prism = {}
            resolved_kind = row["doc_kind"]
            if resolved_kind == "auto" or (prism.get("doc_kind") in VALID_DOC_KINDS and float(prism.get("confidence") or 0) >= 0.72 and not row["doc_kind"]):
                resolved_kind = prism.get("doc_kind") or "letter"
            elif resolved_kind not in VALID_DOC_KINDS:
                resolved_kind = "letter"
            db.execute(
                """
                update heirlooms
                set status = ?, job_id = ?, extracted_text = ?, doc_kind = ?, prism_json = ?, error = null
                where id = ?
                """,
                ("READY", res.get("job_id"), extracted, resolved_kind, dumps(prism), heirloom_id),
            )
        except AppError as exc:
            db.execute("update heirlooms set status = ?, error = ? where id = ?", ("FAILED", exc.message, heirloom_id))
        except Exception:  # noqa: BLE001
            db.execute(
                "update heirlooms set status = ?, error = ? where id = ?",
                ("FAILED", "Could not read text from this document. Try a clearer, well-lit photo.", heirloom_id),
            )
        finally:
            tmp_img.unlink(missing_ok=True)


@router.get("/heirlooms")
def list_heirlooms(auth: dict = Depends(require_member)):
    db = get_db()
    fid = auth["family"]["id"]
    me_id = auth["member"]["id"]
    rows = db.query("select * from heirlooms where family_id = ? order by created_at desc", (fid,))
    items = [_serialize_heirloom(r, me_id) for r in rows]
    stats = {
        "total": len(items),
        "ready": sum(1 for i in items if i["status"] == "READY"),
        "processing": sum(1 for i in items if i["status"] == "PROCESSING"),
        "letters": sum(1 for i in items if i["doc_kind"] == "letter"),
        "wedding_cards": sum(1 for i in items if i["doc_kind"] == "wedding_card"),
        "album_pages": sum(1 for i in items if i["doc_kind"] == "album_page"),
        "postcards": sum(1 for i in items if i["doc_kind"] == "postcard"),
    }
    return {"heirlooms": items, "stats": stats}


@router.post("/heirlooms")
async def create_heirloom(
    background: BackgroundTasks,
    photo: UploadFile = File(...),
    title: str = Form(default=""),
    doc_kind: str = Form(default="letter"),
    source_language: str = Form(default="hi-IN"),
    year_label: str = Form(default=""),
    auth: dict = Depends(require_member),
):
    img_bytes = await photo.read()
    check_image(photo.content_type, len(img_bytes))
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

    hid = new_id()
    fid = auth["family"]["id"]
    me_id = auth["member"]["id"]
    clean_kind = doc_kind if doc_kind in VALID_DOC_KINDS else "letter"
    p_path = f"{fid}/heirlooms/{hid}/scan-{secrets.token_hex(6)}.{ext}"
    await asyncio.to_thread(get_storage().save, p_path, img_bytes)

    get_db().execute(
        """
        insert into heirlooms (
          id, family_id, author_id, photo_path, title, doc_kind, source_language, year_label,
          status, translations_json, narrations_json, prism_json, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            hid,
            fid,
            me_id,
            p_path,
            title.strip() or clean_kind.replace("_", " ").title(),
            clean_kind,
            source_language or "hi-IN",
            year_label.strip()[:20],
            "PROCESSING",
            "{}",
            "{}",
            "{}",
            utcnow(),
        ),
    )
    background.add_task(_process_heirloom_scan, hid)
    row = get_db().one("select * from heirlooms where id = ?", (hid,))
    return _serialize_heirloom(row, me_id)


@router.get("/heirlooms/{heirloom_id}")
def get_heirloom(heirloom_id: str, auth: dict = Depends(require_member)):
    row = get_db().one("select * from heirlooms where id = ? and family_id = ?", (heirloom_id, auth["family"]["id"]))
    if not row:
        raise AppError("not_found", "Heirloom not found.", 404)
    return _serialize_heirloom(row, auth["member"]["id"])


@router.post("/heirlooms/{heirloom_id}/translate")
def translate_heirloom(heirloom_id: str, body: HeirloomLangRequest, auth: dict = Depends(require_member)):
    db = get_db()
    fid = auth["family"]["id"]
    row = db.one("select * from heirlooms where id = ? and family_id = ?", (heirloom_id, fid))
    if not row:
        raise AppError("not_found", "Heirloom not found.", 404)
    if not (row.get("extracted_text") or "").strip():
        raise AppError("not_ready", "This heirloom has no extracted text yet.", 409)
    target = body.language or "en-IN"
    if target.split("-")[0] == (row.get("source_language") or "hi-IN").split("-")[0]:
        return {"language": row["source_language"], "text": row["extracted_text"], "cached": True}

    translations = loads(row.get("translations_json"), {}) or {}
    if target in translations:
        return {"language": target, "text": translations[target], "cached": True}

    with named_lock(f"heirloom-tr:{heirloom_id}:{target}") as acquired:
        if not acquired:
            raise AppError("busy", "Translation is already in progress.", 409)
        names = [m["name"] for m in db.query("select name from members where family_id = ?", (fid,))]
        translated = sarvam.translate_text(
            row["extracted_text"],
            source=row["source_language"],
            target=target,
            names=names,
            family_id=fid,
        ).strip()
        translations[target] = translated
        db.execute("update heirlooms set translations_json = ? where id = ?", (dumps(translations), heirloom_id))
        return {"language": target, "text": translated, "cached": False}


@router.post("/heirlooms/{heirloom_id}/read-aloud")
def read_heirloom_aloud(heirloom_id: str, body: HeirloomLangRequest, auth: dict = Depends(require_member)):
    db = get_db()
    storage = get_storage()
    settings = get_settings()
    fid = auth["family"]["id"]
    row = db.one("select * from heirlooms where id = ? and family_id = ?", (heirloom_id, fid))
    if not row:
        raise AppError("not_found", "Heirloom not found.", 404)
    src_text = (row.get("extracted_text") or "").strip()
    if not src_text:
        raise AppError("not_ready", "Wait for the scan to finish before reading aloud.", 409)

    lang = body.language or row["source_language"]
    narrations = loads(row.get("narrations_json"), {}) or {}
    existing = narrations.get(lang)
    if isinstance(existing, dict) and existing.get("path"):
        return {
            "language": lang,
            "audio_url": public_media_url(existing["path"]),
            "peaks": existing.get("peaks") or [],
            "cached": True,
        }

    translations = loads(row.get("translations_json"), {}) or {}
    if lang.split("-")[0] == (row.get("source_language") or "hi-IN").split("-")[0]:
        speak_text = src_text
    elif lang in translations:
        speak_text = translations[lang]
    else:
        names = [m["name"] for m in db.query("select name from members where family_id = ?", (fid,))]
        speak_text = sarvam.translate_text(src_text, source=row["source_language"], target=lang, names=names, family_id=fid)
        translations[lang] = speak_text
        db.execute("update heirlooms set translations_json = ? where id = ?", (dumps(translations), heirloom_id))

    with named_lock(f"heirloom-tts:{heirloom_id}:{lang}") as acquired:
        if not acquired:
            raise AppError("busy", "Audio narration is already being prepared.", 409)
        work_dir = settings.data_dir / "work" / f"heirloom-tts-{heirloom_id}"
        work_dir.mkdir(parents=True, exist_ok=True)
        out_wav = work_dir / f"{lang}.wav"
        try:
            sarvam.speak_narration(speak_text[:480], lang, out_wav, family_id=fid)
            audio_path = f"{fid}/heirlooms/{heirloom_id}/read-{lang}-{secrets.token_hex(4)}.wav"
            storage.save(audio_path, out_wav.read_bytes())
            try:
                peaks = audio_svc.compute_peaks(out_wav, bars=64)
            except Exception:
                peaks = [0.3] * 64
            narrations[lang] = {"path": audio_path, "peaks": peaks}
            db.execute("update heirlooms set narrations_json = ? where id = ?", (dumps(narrations), heirloom_id))
            return {
                "language": lang,
                "audio_url": public_media_url(audio_path),
                "peaks": peaks,
                "cached": False,
            }
        finally:
            out_wav.unlink(missing_ok=True)


@router.post("/heirlooms/{heirloom_id}/retry")
def retry_heirloom_scan(heirloom_id: str, background: BackgroundTasks, auth: dict = Depends(require_member)):
    db = get_db()
    fid = auth["family"]["id"]
    row = db.one("select * from heirlooms where id = ? and family_id = ?", (heirloom_id, fid))
    if not row:
        raise AppError("not_found", "Heirloom not found.", 404)
    if row["author_id"] != auth["member"]["id"]:
        raise AppError("forbidden", "Only the uploader can retry this scan.", 403)
    if row["status"] == "READY":
        return _serialize_heirloom(row, auth["member"]["id"])
    db.execute("update heirlooms set status = ?, error = null where id = ?", ("PROCESSING", heirloom_id))
    background.add_task(_process_heirloom_scan, heirloom_id)
    updated = db.one("select * from heirlooms where id = ?", (heirloom_id,))
    return _serialize_heirloom(updated, auth["member"]["id"])


@router.delete("/heirlooms/{heirloom_id}")
def delete_heirloom(heirloom_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    fid = auth["family"]["id"]
    row = db.one("select * from heirlooms where id = ? and family_id = ?", (heirloom_id, fid))
    if not row:
        raise AppError("not_found", "Heirloom not found.", 404)
    if row["author_id"] != auth["member"]["id"]:
        raise AppError("forbidden", "Only the uploader can delete this heirloom.", 403)
    get_storage().delete_prefix(f"{fid}/heirlooms/{heirloom_id}")
    db.execute("delete from heirlooms where id = ?", (heirloom_id,))
    return {"ok": True}
