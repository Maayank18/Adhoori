import secrets

from fastapi import APIRouter, BackgroundTasks, File, Form, UploadFile

from app.auth import elder_link_or_404
from app.config import get_settings
from app.db import dumps, get_db, loads, new_id, utcnow
from app.errors import AppError
from app.security import public_media_url
from app.services import sarvam
from app.services.pipeline import process_story
from app.services.sarvam import speak_narration, translate_text
from app.storage import check_audio, get_storage

router = APIRouter()

CONSENT_PROMPTS = {
    "hi-IN": "क्या हम आपकी आवाज़ से अनुवाद सुना सकते हैं? हम सिर्फ़ वही बोलेंगे जो आपने कहा।",
    "ta-IN": "நீங்கள் சொன்னதை மட்டும் மொழிபெயர்த்து உங்கள் குரலில் கேட்கலாமா?",
    "te-IN": "మీరు చెప్పినదాన్ని మాత్రమే అనువదించి మీ గొంతులో వినిపించవచ్చా?",
    "bn-IN": "আপনি যা বলেছেন শুধু সেটিই অনুবাদ করে আপনার কণ্ঠে শোনাতে পারি কি?",
    "mr-IN": "तुम्ही जे म्हणालात फक्त त्याचेच भाषांतर तुमच्या आवाजात ऐकवू शकतो का?",
    "gu-IN": "તમે જે કહ્યું છે ફક્ત તેનું જ ભાષાંતર તમારા અવાજમાં સંભળાવી શકીએ?",
    "kn-IN": "ನೀವು ಹೇಳಿದ್ದನ್ನು ಮಾತ್ರ ಅನುವಾದಿಸಿ ನಿಮ್ಮ ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿಸಬಹುದೇ?",
    "ml-IN": "നിങ്ങൾ പറഞ്ഞത് മാത്രം വിവർത്തനം ചെയ്ത് നിങ്ങളുടെ ശബ്ദത്തിൽ കേൾപ്പിക്കാമോ?",
    "pa-IN": "ਕੀ ਅਸੀਂ ਸਿਰਫ਼ ਉਹ ਹੀ ਅਨੁਵਾਦ ਕਰਕੇ ਤੁਹਾਡੀ ਆਵਾਜ਼ ਵਿੱਚ ਸੁਣਾ ਸਕਦੇ ਹਾਂ ਜੋ ਤੁਸੀਂ ਕਿਹਾ?",
    "en-IN": "May we play a translation in your voice? It will only speak what you said.",
}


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
    teller_lang = teller["language"] if teller else "hi-IN"
    asker_lang = asker["language"] if asker else "hi-IN"
    question = story["question"]
    pipeline = loads(story.get("pipeline_json"), {}) or {}
    spoken = pipeline.get("question_translated")
    if not spoken:
        if asker and teller and asker_lang != teller_lang:
            spoken = translate_text(question, asker_lang, teller_lang, family_id=story["family_id"])
        else:
            spoken = question
        pipeline["question_translated"] = spoken
        db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story["id"]))

    audio_row = db.one("select * from audio where story_id = ? and kind = ?", (story["id"], "question"))
    if not audio_row:
        settings = get_settings()
        dest = settings.data_dir / "work" / story["id"] / "question.wav"
        speak_narration(spoken, teller_lang, dest, family_id=story["family_id"])
        path = f"{story['family_id']}/{story['id']}/question-{secrets.token_hex(8)}.wav"
        get_storage().save(path, dest.read_bytes())
        db.execute(
            "insert into audio (id, story_id, kind, language, path, created_at) values (?, ?, ?, ?, ?, ?)",
            (new_id(), story["id"], "question", teller_lang, path, utcnow()),
        )
        audio_row = {"path": path}

    # Global per-language cache for the static consent prompt (synthesize ONCE per language ever!).
    storage = get_storage()
    safe_lang = "".join(ch for ch in teller_lang if ch.isalnum() or ch == "-") or "hi-IN"
    shared_prompt_key = f"shared/consent_prompt-{safe_lang}.wav"
    if not storage.exists(shared_prompt_key):
        settings = get_settings()
        prompt_text = CONSENT_PROMPTS.get(teller_lang, CONSENT_PROMPTS["hi-IN"])
        dest = settings.data_dir / "work" / "shared" / f"consent_prompt-{safe_lang}.wav"
        speak_narration(prompt_text, teller_lang, dest, family_id=story["family_id"])
        storage.save(shared_prompt_key, dest.read_bytes())
    consent_prompt_row = {"path": shared_prompt_key}

    consent = db.one("select granted from consents where story_id = ? order by created_at desc", (story["id"],))
    preview_row = db.one("select * from audio where story_id = ? and kind = ?", (story["id"], "part1"))
    return {
        "story_id": story["id"],
        "status": story["status"],
        "question": spoken,
        "question_original": question,
        "question_cloned": bool(pipeline.get("question_cloned")),
        "asker_name": asker["name"] if asker else "",
        "teller_name": teller["name"] if teller else "",
        "language": teller_lang,
        "photo_url": public_media_url(photo["path"]) if photo else None,
        "question_audio_url": public_media_url(audio_row["path"]),
        "consent_prompt_audio_url": public_media_url(consent_prompt_row["path"]),
        "consent_granted": None if not consent else bool(consent["granted"]),
        "clone_preview_url": public_media_url(preview_row["path"]) if preview_row and pipeline.get("cloned") else None,
        "clone_approved": pipeline.get("clone_approved"),
        "cut_candidates": pipeline.get("cut_candidates") or [],
        "follow_up": story["follow_up"],
    }


@router.post("/ask/{token}/approve-voice")
def approve_voice(token: str, approved: bool = Form(...)):
    """Allow the teller to approve or reject the previewed cloned voice."""
    _, story = _story_for_token(token)
    db = get_db()
    pipeline = loads(story.get("pipeline_json"), {}) or {}
    pipeline["clone_approved"] = bool(approved)
    if not approved:
        orig_p1 = db.one("select * from audio where story_id = ? and kind = ?", (story["id"], "part1_original"))
        orig_p2 = db.one("select * from audio where story_id = ? and kind = ?", (story["id"], "part2_original"))
        if orig_p1:
            p1 = db.one("select id from audio where story_id = ? and kind = ?", (story["id"], "part1"))
            if p1:
                db.execute(
                    "update audio set path = ?, language = ? where id = ?",
                    (orig_p1["path"], orig_p1["language"], p1["id"]),
                )
        if orig_p2:
            p2 = db.one("select id from audio where story_id = ? and kind = ?", (story["id"], "part2"))
            if p2:
                db.execute(
                    "update audio set path = ?, language = ? where id = ?",
                    (orig_p2["path"], orig_p2["language"], p2["id"]),
                )
        pipeline["cloned"] = False
        pipeline["clone_status"] = "rejected"
    db.execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story["id"]))
    return {"ok": True, "approved": bool(approved), "cloned": bool(pipeline.get("cloned"))}


@router.post("/ask/{token}/cut")
def choose_story_cut(token: str, background: BackgroundTasks, cut_after: int = Form(...)):
    """Allow the teller to pick one of the proposed candidate cut sentences (capped to control spend)."""
    _, story = _story_for_token(token)
    if story["status"] in {"COMPLETE", "PROCESSING"}:
        raise AppError("conflict", "Cannot change the cut right now.", 409)
    db = get_db()
    pipeline = loads(story.get("pipeline_json"), {}) or {}
    changes = int(pipeline.get("cut_changes") or 0)
    max_changes = get_settings().max_story_cut_changes
    if changes >= max_changes:
        raise AppError("cut_limit", "You have already updated the cut for this story.", 429)
    artifacts = db.one("select * from processing_artifacts where story_id = ?", (story["id"],)) or {}
    cut_info = loads(artifacts.get("cut_json"), {}) or {}
    candidates = cut_info.get("candidates") or []
    match = next((c for c in candidates if int(c["cut_after"]) == int(cut_after)), None)
    if not match:
        raise AppError("invalid_cut", "That cut option is not available for this story.", 400)
    cut_info["cut_ms"] = int(match["cut_ms"])
    db.execute("update processing_artifacts set cut_json = ? where story_id = ?", (dumps(cut_info), story["id"]))
    pipeline["cut_changes"] = changes + 1
    pipeline.pop("translated_p1", None)
    pipeline.pop("translated_p2", None)
    pipeline.pop("cloned_p1_ready", None)
    pipeline.pop("cloned_p2_ready", None)
    db.execute("update stories set status = ?, pipeline_json = ? where id = ?", ("RECORDED", dumps(pipeline), story["id"]))
    background.add_task(process_story, story["id"])
    return {"ok": True, "status": "PROCESSING", "cut_after": int(cut_after)}


@router.post("/ask/{token}/consent")
async def save_consent(
    token: str,
    granted: bool = Form(...),
    file: UploadFile | None = File(default=None),
):
    _, story = _story_for_token(token)
    path = None
    if granted and file is None:
        raise AppError("consent_audio_required", "Please record your spoken permission before choosing Yes.", 400)
    prism_consent = None
    effective_granted = bool(granted)
    if file is not None:
        data = await file.read()
        check_audio(len(data))
        suffix = "webm"
        if file.filename and "." in file.filename:
            suffix = file.filename.rsplit(".", 1)[-1][:8]
        path = f"{story['family_id']}/{story['id']}/consent-{secrets.token_hex(8)}.{suffix}"
        get_storage().save(path, data)
        # Sarvam Prism spoken consent double-check (safety net: never overrides explicit refusal).
        if effective_granted:
            work_dir = get_settings().data_dir / "work" / f"consent-{story['id']}"
            work_dir.mkdir(parents=True, exist_ok=True)
            tmp_audio = work_dir / f"clip.{suffix}"
            try:
                tmp_audio.write_bytes(data)
                teller = get_db().one("select language from members where id = ?", (story["teller_id"],))
                stt = sarvam.transcribe_wav(
                    tmp_audio,
                    language=(teller or {}).get("language") or "hi-IN",
                    mode="codemix",
                    family_id=story["family_id"],
                )
                prism_consent = sarvam.classify_spoken_consent(stt.get("transcript") or "", family_id=story["family_id"])
                if prism_consent.get("decision") == "refused" and float(prism_consent.get("confidence") or 0) >= 0.75:
                    effective_granted = False
            except Exception:
                prism_consent = None
            finally:
                tmp_audio.unlink(missing_ok=True)
    elif granted:
        raise AppError("consent_audio_required", "Please record your spoken permission before choosing Yes.", 400)
    get_db().execute(
        "insert into consents (id, member_id, story_id, granted, audio_path, created_at) values (?, ?, ?, ?, ?, ?)",
        (new_id(), story["teller_id"], story["id"], 1 if effective_granted else 0, path, utcnow()),
    )
    if prism_consent:
        pipeline = loads(story.get("pipeline_json"), {}) or {}
        pipeline["consent_prism"] = prism_consent
        get_db().execute("update stories set pipeline_json = ? where id = ?", (dumps(pipeline), story["id"]))
    return {"ok": True, "granted": effective_granted, "consent_check": prism_consent}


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
    path = f"{story['family_id']}/{story['id']}/original-{secrets.token_hex(8)}.{suffix}"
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
