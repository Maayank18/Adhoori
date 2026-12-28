from __future__ import annotations

import asyncio
import json
import secrets

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.auth import require_member
from app.config import get_settings
from app.db import get_db
from app.errors import AppError
from app.security import public_media_url
from app.services import audio as audio_svc
from app.services import groq_chat, sarvam
from app.storage import check_audio, get_storage, safe_audio_ext

router = APIRouter()


def _has_own_voice_consent(member_id: str) -> bool:
    row = get_db().one(
        "select 1 as ok from consents where member_id = ? and granted = 1 and revoked_at is null limit 1",
        (member_id,),
    )
    return bool(row)


@router.get("/companion/status")
def companion_status(auth: dict = Depends(require_member)):
    settings = get_settings()
    me = auth["member"]
    row = get_db().one("select voice_id from members where id = ?", (me["id"],))
    voice_id = (row.get("voice_id") if row else None) or ""
    has_consent = _has_own_voice_consent(me["id"])
    has_groq = bool(settings.groq_keys)
    return {
        "enabled": True,
        "has_groq": has_groq,
        "groq_key_count": len(settings.groq_keys),
        "model": settings.groq_model if has_groq else ("sarvam-105b-conversations" if not settings.mock_ai else "mock-companion"),
        "provider_label": "Groq AI Companion" if has_groq else ("Sarvam 105B Companion" if not settings.mock_ai else "Demo Companion"),
        "has_my_voice_consent": has_consent,
        "has_my_voice_id": bool(voice_id),
    }


@router.post("/companion/turn")
async def companion_turn(
    file: UploadFile | None = File(default=None),
    text_content: str = Form(default=""),
    language: str = Form(default=""),
    history: str = Form(default="[]"),
    use_my_voice: bool = Form(default=False),
    auth: dict = Depends(require_member),
):
    """Self-talk AI Memory Companion turn.

    - Transcribes user voice with Sarvam Saaras v4 (if audio uploaded).
    - Generates a short, warm, honest AI reflection via Groq (5-key rotation, Sarvam 105B fallback).
    - Speaks back using YOUR OWN consented voice clone ONLY if you opted in AND recorded consent;
      otherwise uses Sarvam Bulbul v4 Flash.
    """
    settings = get_settings()
    storage = get_storage()
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    fid = family["id"]

    lang = (language or me.get("language") or "hi-IN").strip() or "hi-IN"
    try:
        parsed_history = json.loads(history or "[]")
        if not isinstance(parsed_history, list):
            parsed_history = []
    except Exception:
        parsed_history = []

    work_dir = settings.data_dir / "work" / f"companion-{secrets.token_hex(6)}"
    work_dir.mkdir(parents=True, exist_ok=True)
    user_text = text_content.strip()
    raw_in = work_dir / "input.bin"
    wav_in = work_dir / "input.wav"
    out_wav = work_dir / "reply.wav"

    try:
        if file is not None:
            audio_bytes = await file.read()
            check_audio(len(audio_bytes))
            suffix = safe_audio_ext(file.filename)
            raw_in = work_dir / f"input.{suffix}"
            raw_in.write_bytes(audio_bytes)
            try:
                audio_svc.convert_to_wav(raw_in, wav_in)
                stt_path = wav_in
            except Exception:
                stt_path = raw_in
            stt = await asyncio.to_thread(
                sarvam.transcribe_wav,
                stt_path,
                language=lang,
                mode="codemix",
                keyterms=[me["name"]],
                family_id=fid,
            )
            user_text = (stt.get("transcript") or "").strip() or user_text

        if not user_text:
            raise AppError("empty_message", "Could not hear clear speech — try speaking a little closer or type a note.", 400)

        ai_res = await asyncio.to_thread(
            groq_chat.generate_companion_reply,
            user_text,
            user_name=me["name"],
            language=lang,
            history=parsed_history,
            family_id=fid,
        )
        reply_text = ai_res["text"]

        # Optional spoken reply: use YOUR OWN consented voice clone ONLY if explicitly consented & saved!
        voice_mode = "text"
        audio_url = None
        peaks: list[float] = []
        note = "AI Companion · clearly labeled, never impersonates another person."

        member_row = db.one("select voice_id from members where id = ?", (me["id"],))
        my_voice_id = (member_row.get("voice_id") if member_row else None) or ""
        can_use_my_clone = bool(use_my_voice and my_voice_id and _has_own_voice_consent(me["id"]))

        try:
            if can_use_my_clone:
                await asyncio.to_thread(
                    sarvam.clone_speech, my_voice_id, reply_text, lang, out_wav, fid
                )
                voice_mode = "my_clone"
                note = "AI-generated reflection spoken in your own consented voice."
            else:
                await asyncio.to_thread(
                    sarvam.speak_narration, reply_text, lang, out_wav, fid
                )
                voice_mode = "bulbul"
                if use_my_voice and not can_use_my_clone:
                    note = "Spoken by Sarvam Bulbul — record your own voice consent on a story first to enable self-voice mode."
                else:
                    note = "Spoken by Sarvam Bulbul · AI Memory Companion."
            audio_key = f"{fid}/companion/{me['id']}-{secrets.token_hex(6)}.wav"
            await asyncio.to_thread(storage.save, audio_key, out_wav.read_bytes())
            audio_url = public_media_url(audio_key)
            try:
                peaks = audio_svc.compute_peaks(out_wav, bars=48)
            except Exception:
                peaks = [0.32] * 48
        except AppError as exc:
            note = f"Voice playback unavailable right now ({exc.message}) — showing text reply."
        except Exception:
            note = "Voice playback unavailable right now — showing text reply."

        return {
            "user_text": user_text,
            "reply_text": reply_text,
            "language": lang,
            "audio_url": audio_url,
            "peaks": peaks,
            "voice_mode": voice_mode,
            "provider": ai_res["provider"],
            "model": ai_res["model"],
            "note": note,
        }
    finally:
        for p in work_dir.glob("*"):
            p.unlink(missing_ok=True)
        try:
            work_dir.rmdir()
        except Exception:
            pass
