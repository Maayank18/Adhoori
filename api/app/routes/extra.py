import base64
import hashlib
import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from app.auth import require_family
from app.db import get_db, new_id, utcnow
from app.errors import AppError
from app.security import is_consent_media_path, public_media_url, verify_media
from app.services import sarvam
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
    dest = settings.data_dir / "work" / f"ask-{new_id()}.webm"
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
    dest = settings.data_dir / "work" / f"cmd-{new_id()}.webm"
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


_SAMPLE_CACHE: dict | None = None
_SAMPLE_TR_CACHE: dict[str, dict] = {}
_DEMO_TR_CACHE: dict[str, dict] = {}
_VALID_SAMPLE_LANGS = {"hi-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN", "gu-IN", "kn-IN", "ml-IN", "pa-IN", "en-IN"}


def _speak_to_data_url(text: str, language: str) -> tuple[str | None, list[float]]:
    """Generate a compact Sarvam Bulbul WAV data URL + waveform peaks (bounded at 480 chars)."""
    from app.services import audio as audio_svc

    settings = get_settings()
    work_dir = settings.data_dir / "work" / f"tts-{hashlib.sha1(f'{language}:{text}'.encode('utf-8')).hexdigest()[:12]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    wav_path = work_dir / "out.wav"
    try:
        sarvam.speak_narration(text[:480], language, wav_path)
        raw = wav_path.read_bytes()
        data_url = "data:audio/wav;base64," + base64.b64encode(raw).decode("ascii")
        try:
            peaks = audio_svc.compute_peaks(wav_path, bars=48)
        except Exception:
            peaks = [0.3] * 48
        return data_url, peaks
    finally:
        wav_path.unlink(missing_ok=True)
        try:
            work_dir.rmdir()
        except Exception:
            pass


class DemoTranslateSpeakRequest(BaseModel):
    text: str
    source_language: str = "hi-IN"
    target_language: str = "en-IN"
    want_audio: bool = True


@router.post("/demo/translate-speak")
def demo_translate_speak(body: DemoTranslateSpeakRequest):
    """Public, permanently cached Sarvam Translate + Bulbul narration for Demo Universe (all 10 Indian languages)."""
    target = (body.target_language or "en-IN").strip()
    source = (body.source_language or "hi-IN").strip()
    text = (body.text or "").strip()[:600]
    if target not in _VALID_SAMPLE_LANGS:
        raise AppError("unsupported_language", "Please choose one of the 10 supported Indian languages.", 400)
    if not text:
        raise AppError("empty_text", "No text available to translate.", 400)

    cache_key = f"{hashlib.sha1(text.encode('utf-8')).hexdigest()[:16]}:{target}"
    cached = _DEMO_TR_CACHE.get(cache_key)
    if cached and (not body.want_audio or cached.get("audio_url")):
        return {**cached, "cached": True}

    settings = get_settings()
    if settings.mock_ai:
        audio_url, peaks = (None, [])
        if body.want_audio:
            try:
                audio_url, peaks = _speak_to_data_url(text, target)
            except Exception:
                audio_url, peaks = (None, [])
        entry = {
            "language": target,
            "text": text if source == target else f"[{target}] {text}",
            "audio_url": audio_url,
            "peaks": peaks,
            "cloned": False,
            "note": "Mock mode preview — set MOCK_AI=false with SARVAM_API_KEY for live voice translation.",
        }
        _DEMO_TR_CACHE[cache_key] = entry
        return {**entry, "cached": False}

    translated = (
        text
        if source.split("-")[0] == target.split("-")[0]
        else sarvam.translate_text(text, source=source, target=target, names=["Mayank", "Nani", "Dadu", "Kanchan", "Deepak", "Emily", "Tom", "Steve", "Kavya", "Rohan", "Priya", "Arjun"])
    ).strip()

    audio_url, peaks = (None, [])
    note = "Translated & spoken by Sarvam Translate + Bulbul v4 Flash (cached for instant replay)."
    if body.want_audio:
        try:
            audio_url, peaks = _speak_to_data_url(translated, target)
        except Exception:
            note = "Translated text ready (audio narration unavailable right now)."

    entry = {
        "language": target,
        "text": translated,
        "audio_url": audio_url,
        "peaks": peaks,
        "cloned": False,
        "note": note,
    }
    _DEMO_TR_CACHE[cache_key] = entry
    return {**entry, "cached": False}


@router.post("/demo/translate-speak-audio")
async def demo_translate_speak_audio(
    file: UploadFile = File(...),
    source_language: str = Form(default=""),
    target_language: str = Form(default="en-IN"),
):
    """Real-time Demo audio translator: Saaras v4 STT -> Sarvam Translate -> Bulbul v4 Flash speech (all 10 languages)."""
    from app.services import audio as audio_svc
    from app.storage import safe_audio_ext

    target = (target_language or "en-IN").strip()
    if target not in _VALID_SAMPLE_LANGS:
        raise AppError("unsupported_language", "Please choose one of the 10 supported Indian languages.", 400)

    data = await file.read()
    check_audio(len(data))
    settings = get_settings()
    work_dir = settings.data_dir / "work" / f"demo-stt-{new_id()}"
    work_dir.mkdir(parents=True, exist_ok=True)
    raw = work_dir / f"source.{safe_audio_ext(file.filename)}"
    wav = work_dir / "converted.wav"
    try:
        raw.write_bytes(data)
        try:
            audio_svc.convert_to_wav(raw, wav)
            if audio_svc.duration_ms(wav) > settings.max_short_audio_seconds * 1000 + 5000:
                raise AppError("audio_too_long", f"Please keep clips under {settings.max_short_audio_seconds} seconds.", 400)
            stt_in = wav
        except AppError:
            raise
        except Exception:
            stt_in = raw

        lang_hint = source_language.strip() if source_language and source_language != "auto" else None
        stt = transcribe_wav(stt_in, language=lang_hint, mode="codemix")
        transcript = (stt.get("transcript") or "").strip()
        detected = stt.get("language_code") or source_language or "hi-IN"
        if not transcript:
            raise AppError("empty_transcript", "Could not hear clear speech — try speaking a little closer.", 422)

        translated = (
            transcript
            if detected.split("-")[0] == target.split("-")[0]
            else sarvam.translate_text(transcript, source=detected, target=target)
        ).strip()

        audio_url, peaks = (None, [])
        note = "Transcribed with Sarvam Saaras v4 · Translated & spoken with Bulbul v4 Flash."
        try:
            audio_url, peaks = _speak_to_data_url(translated, target)
        except Exception:
            note = "Transcribed & translated (audio narration unavailable right now)."

        return {
            "transcript": transcript,
            "detected_language": detected,
            "language": target,
            "text": translated,
            "audio_url": audio_url,
            "peaks": peaks,
            "cloned": False,
            "note": note,
            "cached": False,
        }
    finally:
        raw.unlink(missing_ok=True)
        wav.unlink(missing_ok=True)
        try:
            work_dir.rmdir()
        except Exception:
            pass


class SampleTranslateRequest(BaseModel):
    language: str = "en-IN"


@router.post("/sample/translate")
def translate_sample_story(body: SampleTranslateRequest):
    """Cached public translation + Bulbul spoken audio of the sample story in all 10 Indian languages."""
    from app.fixtures.sample import SAMPLE_STORY

    lang = (body.language or "en-IN").strip()
    if lang not in _VALID_SAMPLE_LANGS:
        raise AppError("unsupported_language", "Please pick one of the 10 supported Indian languages.", 400)

    if lang == "hi-IN":
        return {
            "language": "hi-IN",
            "question": SAMPLE_STORY["question_hi"],
            "part1": SAMPLE_STORY["part1_hi"],
            "part2": SAMPLE_STORY["part2_hi"],
            "audio_url": "/sample/part1.wav",
            "part2_audio_url": "/sample/part2.wav",
            "peaks": [],
            "cached": True,
        }
    if lang == "ta-IN":
        return {
            "language": "ta-IN",
            "question": SAMPLE_STORY["question_ta"],
            "part1": SAMPLE_STORY["original_ta"].split("அவர் கையில்")[0].strip(),
            "part2": "அவர் கையில் " + SAMPLE_STORY["original_ta"].split("அவர் கையில்")[1].strip()
            if "அவர் கையில்" in SAMPLE_STORY["original_ta"]
            else "",
            "audio_url": "/sample/original.wav",
            "part2_audio_url": None,
            "peaks": [],
            "cached": True,
        }
    if lang in _SAMPLE_TR_CACHE:
        return {**_SAMPLE_TR_CACHE[lang], "cached": True}

    settings = get_settings()
    if settings.mock_ai:
        raise AppError("mock_mode", "Live translation requires Sarvam AI to be enabled.", 503)

    # Single batched Sarvam Translate call (67% fewer API calls & ~3x lower latency vs 3 separate calls).
    sep = "\n[[[ADHOORI_SPLIT]]]\n"
    combined = f"{SAMPLE_STORY['question_hi']}{sep}{SAMPLE_STORY['part1_hi']}{sep}{SAMPLE_STORY['part2_hi']}"
    translated_all = sarvam.translate_text(combined, source="hi-IN", target=lang, names=["Riya", "Nani"])
    parts = [p.strip() for p in translated_all.split("[[[ADHOORI_SPLIT]]]")]
    if len(parts) == 3 and all(parts):
        q_tr, p1_tr, p2_tr = parts
    else:
        q_tr = sarvam.translate_text(SAMPLE_STORY["question_hi"], source="hi-IN", target=lang, names=["Riya", "Nani"])
        p1_tr = sarvam.translate_text(SAMPLE_STORY["part1_hi"], source="hi-IN", target=lang, names=["Nani"])
        p2_tr = sarvam.translate_text(SAMPLE_STORY["part2_hi"], source="hi-IN", target=lang, names=["Nani"])

    audio_url, peaks = (None, [])
    part2_audio_url = None
    try:
        audio_url, peaks = _speak_to_data_url(p1_tr, lang)
    except Exception:
        audio_url, peaks = (None, [])
    try:
        part2_audio_url, _ = _speak_to_data_url(p2_tr, lang)
    except Exception:
        part2_audio_url = None

    entry = {
        "language": lang,
        "question": q_tr,
        "part1": p1_tr,
        "part2": p2_tr,
        "audio_url": audio_url,
        "part2_audio_url": part2_audio_url,
        "peaks": peaks,
    }
    _SAMPLE_TR_CACHE[lang] = entry
    return {**entry, "cached": False}


@router.get("/sample")
def sample_story():
    global _SAMPLE_CACHE
    from app.fixtures.sample import SAMPLE_STORY
    from app.services.audio import compute_peaks, write_tone_wav

    settings = get_settings()
    if _SAMPLE_CACHE is not None and not settings.mock_ai:
        return _SAMPLE_CACHE

    fixtures_dir = Path(__file__).resolve().parents[1] / "fixtures" / "sample_audio"
    folder = settings.data_dir / "files" / "sample"
    folder.mkdir(parents=True, exist_ok=True)

    real_part1 = _find_sample_asset(fixtures_dir, "part1")
    real_part2 = _find_sample_asset(fixtures_dir, "part2")
    real_original = _find_sample_asset(fixtures_dir, "original")
    using_real_audio = bool(real_part1 and real_part2)

    p1_peaks_path = real_part1 or (folder / "part1.wav")
    p2_peaks_path = real_part2 or (folder / "part2.wav")
    if not real_part1 and not p1_peaks_path.exists():
        write_tone_wav(p1_peaks_path, seconds=8, freq=196)
    if not real_part2 and not p2_peaks_path.exists():
        write_tone_wav(p2_peaks_path, seconds=5, freq=247)

    # Prefer static frontend assets if remote object storage is unavailable/slow so /sample never 500s.
    p1_url = "/sample/part1.wav"
    p2_url = "/sample/part2.wav"
    original_url = "/sample/original.wav" if real_original else None

    try:
        storage = get_storage()
        if real_part1:
            p1_key = f"sample/{real_part1.name}"
            if not storage.exists(p1_key):
                storage.save(p1_key, real_part1.read_bytes())
            p1_url = public_media_url(p1_key)
        else:
            p1_key = "sample/part1.wav"
            if not storage.exists(p1_key):
                storage.save(p1_key, p1_peaks_path.read_bytes())
            p1_url = public_media_url(p1_key)

        if real_part2:
            p2_key = f"sample/{real_part2.name}"
            if not storage.exists(p2_key):
                storage.save(p2_key, real_part2.read_bytes())
            p2_url = public_media_url(p2_key)
        else:
            p2_key = "sample/part2.wav"
            if not storage.exists(p2_key):
                storage.save(p2_key, p2_peaks_path.read_bytes())
            p2_url = public_media_url(p2_key)

        if real_original:
            orig_key = f"sample/{real_original.name}"
            if not storage.exists(orig_key):
                storage.save(orig_key, real_original.read_bytes())
            original_url = public_media_url(orig_key)
    except Exception:
        # Safe fallback keeps /sample 200 OK using bundled static audio on the frontend CDN.
        p1_url = "/sample/part1.wav"
        p2_url = "/sample/part2.wav"
        original_url = "/sample/original.wav" if real_original else None

    payload = {
        "title": SAMPLE_STORY["title"],
        "question": SAMPLE_STORY["question_hi"],
        "teller_name": "Nani",
        "asker_name": "Riya",
        "transcript_part1": SAMPLE_STORY["part1_hi"],
        "transcript_part2": SAMPLE_STORY["part2_hi"],
        "follow_up": SAMPLE_STORY["follow_up"],
        "part1_url": p1_url,
        "part2_url": p2_url,
        "original_url": original_url,
        "peaks": {
            "part1": compute_peaks(p1_peaks_path, bars=64),
            "part2": compute_peaks(p2_peaks_path, bars=64),
            "original": compute_peaks(real_original, bars=64) if real_original else [],
        },
        "using_real_audio": using_real_audio,
        "photo_url": "/sample-wedding.jpg",
    }
    if not settings.mock_ai:
        _SAMPLE_CACHE = payload
    return payload
