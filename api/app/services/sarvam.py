from __future__ import annotations

import base64
import json
import re
from pathlib import Path
from typing import Any

from app.config import get_settings
from app.errors import AppError
from app.fixtures.sample import SAMPLE_STORY
from app.models.schemas import CutDecision, VoiceCommandResult
from app.services.budget import check_and_record
from app.services.cliffhanger import CUT_PROMPT, numbered_sentences_prompt

TRANSLATE_LIMIT = 1900
CLONE_LIMIT = 900
MAX_CLONE_TOTAL_CHARS = 3500
MAX_TTS_CHARS = 500


def _client(timeout_s: float = 45.0):
    settings = get_settings()
    if not settings.sarvam_api_key:
        raise AppError("missing_key", "SARVAM_API_KEY is not configured.", 500)
    from sarvamai import SarvamAI

    return SarvamAI(api_subscription_key=settings.sarvam_api_key, timeout=timeout_s)


def _get_client(timeout_s: float = 45.0):
    try:
        return _client(timeout_s=timeout_s)
    except TypeError:
        return _client()


def _is_transient_ai_error(exc: Exception) -> bool:
    name = type(exc).__name__.lower()
    msg = str(exc).lower()
    return any(
        tok in name or tok in msg
        for tok in ("timeout", "timed out", "connecterror", "readerror", "remoteprotocol", "502", "503", "504")
    )


def _call_sarvam(fn, *, retries: int = 1, timeout_message: str = "Sarvam AI took too long to respond. Please try again."):
    import time

    for attempt in range(retries + 1):
        try:
            return fn()
        except AppError:
            raise
        except Exception as exc:  # noqa: BLE001
            if _is_transient_ai_error(exc):
                if attempt < retries:
                    time.sleep(0.9 * (attempt + 1))
                    continue
                raise AppError("ai_timeout", timeout_message, 504) from exc
            raise


def transcribe_wav(
    path: Path,
    language: str | None = None,
    mode: str = "codemix",
    keyterms: list[str] | None = None,
    family_id: str | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    if settings.mock_ai:
        text = SAMPLE_STORY["original_ta"]
        tokens = text.replace(".", " .").split()
        duration = 8.0
        try:
            from app.services.audio import duration_ms

            duration = max(duration_ms(path) / 1000.0, 1.0)
        except Exception:
            duration = max(len(tokens) * 0.5, 8.0)
        step = duration / max(len(tokens), 1)
        words = []
        for i, token in enumerate(tokens):
            start = i * step
            words.append({"text": token, "start": start, "end": min(duration, start + step * 0.9)})
        return {"transcript": text, "language_code": language or "ta-IN", "words": words}

    dur_s = 1
    try:
        from app.services.audio import duration_ms

        dur_s = max(1, int(round(duration_ms(path) / 1000.0)))
    except Exception:
        dur_s = 1
    check_and_record("stt", units=dur_s, family_id=family_id)

    client = _get_client(timeout_s=60.0)
    kwargs: dict[str, Any] = {
        "model": "saaras:v4",
        "mode": mode if mode in {"transcribe", "codemix", "translate", "verbatim", "translit"} else "codemix",
        "timestamp_granularity": "word",
    }
    if language:
        kwargs["language_code"] = language
    if keyterms:
        cleaned = []
        seen = set()
        for term in keyterms:
            t = (term or "").strip()
            if t and t.lower() not in seen:
                cleaned.append(t)
                seen.add(t.lower())
        if cleaned:
            kwargs["keyterms"] = cleaned[:20]

    def _do_stt():
        with path.open("rb") as handle:
            return client.speech_to_text.transcribe(file=handle, **kwargs)

    response = _call_sarvam(_do_stt, retries=1, timeout_message="Speech transcription timed out. Please try a shorter clip or retry.")
    words = []
    for word in response.words or []:
        words.append(
            {
                "text": word.text,
                "start": word.start,
                "end": word.end,
            }
        )
    return {
        "transcript": response.transcript,
        "language_code": response.language_code,
        "words": words,
    }


def check_preserved_names(source_text: str, translated_text: str, names: list[str] | None) -> list[str]:
    """Return family names that appeared in source_text but are missing from translated_text."""
    if not names or not source_text or not translated_text:
        return []
    missing: list[str] = []
    src_low = source_text.lower()
    tgt_low = translated_text.lower()
    for name in names:
        clean = (name or "").strip()
        if len(clean) >= 2 and clean.lower() in src_low and clean.lower() not in tgt_low:
            missing.append(clean)
    return missing


def translate_text(
    text: str,
    source: str,
    target: str,
    names: list[str] | None = None,
    family_id: str | None = None,
) -> str:
    settings = get_settings()
    if not text.strip():
        return ""
    if source == target:
        return text
    if settings.mock_ai:
        if target.startswith("hi"):
            has_start = "மல்லிகை" in text
            has_end = "பெட்டி" in text or "கடிதம்" in text
            if has_start and has_end:
                return SAMPLE_STORY["translated_hi"]
            if has_end:
                return SAMPLE_STORY["part2_hi"]
            if has_start or len(text) > 40:
                return SAMPLE_STORY["part1_hi"]
            return text
        if target.startswith("ta"):
            return SAMPLE_STORY["question_ta"]
        return text

    # Protect family names present verbatim in the source text with tokens.
    protected = text
    placeholders: dict[str, str] = {}
    if names:
        unique_names = sorted({n.strip() for n in names if n and len(n.strip()) >= 2}, key=len, reverse=True)
        for idx, name in enumerate(unique_names):
            token = f"__ADHOORI_NAME_{idx}__"
            if re.search(re.escape(name), protected, re.IGNORECASE):
                protected = re.sub(re.escape(name), token, protected, flags=re.IGNORECASE)
                placeholders[token] = name

    client = _get_client(timeout_s=45.0)
    chunks = _chunk_text(protected, TRANSLATE_LIMIT)
    check_and_record("translate", units=len(protected), family_id=family_id)
    out: list[str] = []
    for chunk in chunks:
        response = _call_sarvam(
            lambda c=chunk: client.text.translate(
                input=c,
                source_language_code=source,
                target_language_code=target,
                model="sarvam-translate:v1",
            ),
            retries=1,
            timeout_message="Translation timed out. Please retry in a moment.",
        )
        out.append(response.translated_text)
    translated = " ".join(out).strip()
    for token, name in placeholders.items():
        # Tolerate case shifts or spaces inserted around underscores by translation models.
        translated = re.sub(rf"{re.escape(token)}", name, translated, flags=re.IGNORECASE)
        if "__" in translated:
            idx_part = token.strip("_").split("_")[-1]
            translated = re.sub(
                rf"_*\s*ADHOORI\s*_?\s*NAME\s*_?\s*{re.escape(idx_part)}\s*_*",
                name,
                translated,
                flags=re.IGNORECASE,
            )
    return translated


def make_intro_line(teller_name: str, asker_name: str, language: str) -> str:
    if language.startswith("hi"):
        return f"{teller_name} की कहानी, {asker_name} के सवाल पर।"
    if language.startswith("ta"):
        return f"{asker_name} கேட்ட கேள்விக்கு {teller_name} சொல்லும் கதை."
    return f"A story by {teller_name}, asked by {asker_name}."


def choose_cut(sentences: list[dict[str, Any]], family_id: str | None = None) -> CutDecision:
    settings = get_settings()
    if settings.mock_ai:
        max_idx = max(1, len(sentences) - 1)
        cut_after = min(SAMPLE_STORY["cut_after"], max_idx)
        candidates = [
            {"cut_after": cut_after, "reason": "Strongest suspense right before the reveal."},
        ]
        if cut_after > 1:
            candidates.append({"cut_after": cut_after - 1, "reason": "Earlier pause while the mood builds."})
        if cut_after + 1 <= max_idx:
            candidates.append({"cut_after": cut_after + 1, "reason": "Slightly closer to the turning point."})
        return CutDecision(
            cut_after=cut_after,
            title=SAMPLE_STORY["title"],
            follow_up=SAMPLE_STORY["follow_up"],
            suspense=True,
            candidates=candidates[:3],
        )
    client = _get_client(timeout_s=60.0)
    prompt = CUT_PROMPT + "\n\n" + numbered_sentences_prompt(sentences)
    last_error = "Cut model did not return JSON."
    for _ in range(2):
        check_and_record("llm_cut", units=1, family_id=family_id)
        response = _call_sarvam(
            lambda: client.chat.completions_v2(
                model="sarvam-105b",
                messages=[{"role": "user", "content": prompt}],
                temperature=0.2,
                reasoning_effort="low",
                max_tokens=600,
                response_format={"type": "json_object"},
            ),
            retries=0,
            timeout_message="Story editing timed out. Please tap Try again.",
        )
        content = response.choices[0].message.content or ""
        try:
            data = json.loads(_extract_json(content))
            return CutDecision.model_validate(data)
        except Exception as exc:  # noqa: BLE001
            last_error = str(exc)
    raise AppError("cut_failed", last_error, 502)


def speak_narration(text: str, language: str, dest: Path, family_id: str | None = None) -> Path:
    settings = get_settings()
    dest.parent.mkdir(parents=True, exist_ok=True)
    if settings.mock_ai:
        from app.services.audio import write_tone_wav

        write_tone_wav(dest, seconds=max(1.5, min(6.0, len(text) / 12)), freq=330)
        return dest
    bounded = text.strip()[:MAX_TTS_CHARS]
    check_and_record("tts", units=len(bounded), family_id=family_id)
    client = _get_client(timeout_s=45.0)
    speaker = _narrator_for(language)
    response = _call_sarvam(
        lambda: client.text_to_speech.convert(
            text=bounded,
            language_code=language if language in _BULBUL_LANGS else "hi-IN",
            model="bulbul:v4-flash",
            speaker=speaker,
            speech_sample_rate=16000,
            output_audio_codec="wav",
            enable_cached_responses=True,
        ),
        retries=1,
        timeout_message="Voice narration timed out. Please retry in a moment.",
    )
    dest.write_bytes(base64.b64decode(response.audios[0]))
    return dest


def create_voice(clip: Path, name: str, language: str, family_id: str | None = None) -> str:
    settings = get_settings()
    if settings.mock_ai:
        return "svc-mock-voice"
    check_and_record("voice_create", units=1, family_id=family_id)
    client = _get_client(timeout_s=90.0)

    def _do_create():
        with clip.open("rb") as handle:
            return client.voice_cloning.create_voice(
                file=handle,
                name=name[:100],
                language=language,
                remove_background_noise=True,
            )

    created = _call_sarvam(
        _do_create,
        retries=0,
        timeout_message="Creating the voice profile timed out. Please retry in a moment.",
    )
    return created.data.voice_id


def clone_speech(voice_id: str, text: str, language: str, dest: Path, family_id: str | None = None) -> Path:
    settings = get_settings()
    dest.parent.mkdir(parents=True, exist_ok=True)
    if settings.mock_ai:
        from app.services.audio import write_tone_wav

        write_tone_wav(dest, seconds=max(2.0, min(12.0, len(text) / 10)), freq=196)
        return dest
    bounded = text.strip()[:MAX_CLONE_TOTAL_CHARS]
    check_and_record("voice_clone", units=len(bounded), family_id=family_id)
    client = _get_client(timeout_s=90.0)
    chunks = _chunk_text(bounded, CLONE_LIMIT)
    parts: list[Path] = []
    for i, chunk in enumerate(chunks):
        response = _call_sarvam(
            lambda c=chunk: client.voice_cloning.convert(
                voice_id=voice_id,
                text=c,
                language_code=language,
                enable_qc=True,
            ),
            retries=1,
            timeout_message="Voice synthesis timed out. Please retry in a moment.",
        )
        part = dest.parent / f"{dest.stem}_{i}.wav"
        audio_b64 = getattr(response, "audio_b64", None) or getattr(response, "audio", None)
        part.write_bytes(base64.b64decode(audio_b64))
        parts.append(part)
    if len(parts) == 1:
        dest.write_bytes(parts[0].read_bytes())
        return dest
    from app.services.audio import concat_wavs

    return concat_wavs(parts, dest)


def delete_voice(voice_id: str) -> None:
    settings = get_settings()
    if settings.mock_ai or not voice_id or voice_id.startswith("svc-mock"):
        return
    client = _get_client(timeout_s=30.0)
    _call_sarvam(lambda: client.voice_cloning.delete_voice(voice_id=voice_id), retries=0, timeout_message="Voice deletion timed out.")


def understand_command(transcript: str, family_id: str | None = None) -> VoiceCommandResult:
    settings = get_settings()
    if settings.mock_ai:
        lowered = transcript.lower()
        if "courtyard" in lowered or "aangan" in lowered or "आँगन" in transcript:
            return VoiceCommandResult(action="open_courtyard")
        if "call" in lowered or "कॉल" in transcript:
            return VoiceCommandResult(action="call_person", person="Nani")
        if "ask" in lowered or "पूछ" in transcript:
            return VoiceCommandResult(action="ask_question", person="Nani")
        return VoiceCommandResult(action="play_story", person="Nani", topic="shaadi")
    check_and_record("llm_cmd", units=1, family_id=family_id)
    client = _get_client(timeout_s=35.0)
    response = _call_sarvam(
        lambda: client.chat.completions_v2(
            model="sarvam-105b-conversations",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Return only JSON with action one of play_story, ask_question, "
                        "call_person, open_courtyard. Optional person and topic. "
                        "Never return a delete action."
                    ),
                },
                {"role": "user", "content": transcript},
            ],
            temperature=0.1,
            max_tokens=256,
            response_format={"type": "json_object"},
        ),
        retries=1,
        timeout_message="Voice command timed out. Please try again.",
    )
    data = json.loads(_extract_json(response.choices[0].message.content or "{}"))
    result = VoiceCommandResult.model_validate(data)
    if result.action not in {"play_story", "ask_question", "call_person", "open_courtyard"}:
        raise AppError("invalid_command", "That voice command is not allowed.")
    return result


def _chunk_text(text: str, limit: int) -> list[str]:
    if len(text) <= limit:
        return [text]
    parts: list[str] = []
    buf = ""
    for sentence in re.split(r"(?<=[।.!?])\s+", text):
        if len(buf) + len(sentence) + 1 <= limit:
            buf = f"{buf} {sentence}".strip()
        else:
            if buf:
                parts.append(buf)
            buf = sentence[:limit]
    if buf:
        parts.append(buf)
    return parts


def _extract_json(text: str) -> str:
    text = text.strip()
    if text.startswith("{"):
        return text
    match = re.search(r"\{.*\}", text, re.S)
    return match.group(0) if match else text


_BULBUL_LANGS = {
    "hi-IN",
    "bn-IN",
    "ta-IN",
    "te-IN",
    "gu-IN",
    "kn-IN",
    "ml-IN",
    "mr-IN",
    "pa-IN",
    "od-IN",
    "en-IN",
}


def _narrator_for(language: str) -> str:
    mapping = {
        "hi-IN": "roopa_hi_narration",
        "ta-IN": "gokul_ta_narration",
        "en-IN": "aditi_en_stories",
        "te-IN": "kavitha_te_narration",
        "mr-IN": "soham_mr_narration",
    }
    return mapping.get(language, "roopa_hi_narration")


# ---------------------------------------------------------------------------
# Sarvam Prism (Decisions API: noul / choice / score)
# ---------------------------------------------------------------------------

def _as_dict(obj: Any) -> dict[str, Any]:
    if obj is None:
        return {}
    if isinstance(obj, dict):
        return obj
    if hasattr(obj, "model_dump"):
        return obj.model_dump()
    return dict(getattr(obj, "__dict__", {}) or {})


def evaluate_story_safety(transcript: str, family_id: str | None = None) -> dict[str, Any]:
    """Evaluate sensitivity, emotional tone, and suspense strength using Sarvam Prism."""
    text = (transcript or "").strip()
    if not text:
        return {"sensitive": False, "tone": "nostalgic", "tone_confidence": 0.0, "suspense_score": 2, "provider": "heuristic"}
    settings = get_settings()
    if settings.mock_ai:
        from app.services.cliffhanger import looks_sensitive

        sens = looks_sensitive(text)
        return {
            "sensitive": sens,
            "sensitivity_prob": 0.91 if sens else 0.08,
            "tone": "sensitive" if sens else "nostalgic",
            "tone_confidence": 0.88,
            "suspense_score": 1 if sens else 4,
            "provider": "sarvam-prism-mock",
        }
    check_and_record("prism", units=1, family_id=family_id)
    client = _get_client(timeout_s=30.0)
    response = _call_sarvam(
        lambda: client.decisions.create(
            model="sarvam-prism",
            state=text[:12000],
            questions={
                "sensitive": {
                    "type": "noul",
                    "instructions": (
                        "Does this family story involve death, bereavement, grief, serious illness, "
                        "hospitalization, abuse, or violence where pausing on a cliffhanger would be insensitive?"
                    ),
                },
                "tone": {
                    "type": "choice",
                    "instructions": "What is the primary emotional tone of this family story?",
                    "criteria": {
                        "lighthearted": "Warm, funny, playful, or cheerful memory.",
                        "nostalgic": "Fond, reflective memory from the past.",
                        "emotional": "Deeply heartfelt or moving personal moment.",
                        "sensitive": "Painful, tragic, illness, death, or violence.",
                    },
                },
                "suspense_strength": {
                    "type": "score",
                    "instructions": "How strongly does this story build curiosity toward an ending?",
                    "criteria": ["flat", "mild", "curious", "gripping", "unforgettable"],
                },
            },
        ),
        retries=1,
        timeout_message="Story tone check timed out.",
    )
    answers = getattr(response, "answers", None) or {}
    sens_ans = _as_dict(answers.get("sensitive"))
    tone_ans = _as_dict(answers.get("tone"))
    score_ans = _as_dict(answers.get("suspense_strength"))

    noul_val = sens_ans.get("noul")
    if isinstance(noul_val, dict):
        prob_yes = float(noul_val.get("yes", noul_val.get("probability", 0.0)) or 0.0)
        is_sens = prob_yes >= 0.55
    else:
        prob_yes = float(noul_val or 0.0) if isinstance(noul_val, (int, float)) else 0.0
        is_sens = bool(noul_val) if isinstance(noul_val, bool) else prob_yes >= 0.55

    raw_score = score_ans.get("score")
    suspense_score = int(raw_score) if isinstance(raw_score, (int, float)) else 2
    return {
        "sensitive": is_sens,
        "sensitivity_prob": round(prob_yes, 3),
        "tone": str(tone_ans.get("choice") or "nostalgic"),
        "tone_confidence": round(float(tone_ans.get("confidence") or 0.0), 3),
        "suspense_score": suspense_score,
        "provider": "sarvam-prism",
    }


def classify_spoken_consent(transcript: str, family_id: str | None = None) -> dict[str, Any]:
    """Classify an elder's spoken consent reply (haan / nahi / unclear) with Sarvam Prism."""
    text = (transcript or "").strip()
    if not text:
        return {"decision": "unclear", "confidence": 0.0, "provider": "heuristic"}
    settings = get_settings()
    if settings.mock_ai:
        low = text.lower()
        if any(w in low for w in ("no", "nahi", "nahin", "mat", "नहीं", "வேண்டாம்", "இல்லை")):
            return {"decision": "refused", "confidence": 0.94, "provider": "sarvam-prism-mock"}
        if any(w in low for w in ("yes", "haan", "ha", "okay", "हाँ", "हां", "சரி", "ஆம்")):
            return {"decision": "granted", "confidence": 0.95, "provider": "sarvam-prism-mock"}
        return {"decision": "unclear", "confidence": 0.5, "provider": "sarvam-prism-mock"}
    check_and_record("prism", units=1, family_id=family_id)
    client = _get_client(timeout_s=30.0)
    response = _call_sarvam(
        lambda: client.decisions.create(
            model="sarvam-prism",
            state=text[:2000],
            questions={
                "decision": {
                    "type": "choice",
                    "instructions": (
                        "The speaker was asked: 'May we translate your story into another language in your voice?' "
                        "Classify their spoken reply."
                    ),
                    "criteria": {
                        "granted": "Clearly says yes / agrees (e.g. haan, yes, theek hai, sari, aam).",
                        "refused": "Clearly says no / declines (e.g. nahi, no, mat karo, illai, vendaam).",
                        "unclear": "Ambiguous, unrelated, or not audible enough to tell.",
                    },
                }
            },
        ),
        retries=1,
        timeout_message="Consent verification timed out.",
    )
    ans = _as_dict((getattr(response, "answers", None) or {}).get("decision"))
    return {
        "decision": str(ans.get("choice") or "unclear"),
        "confidence": round(float(ans.get("confidence") or 0.0), 3),
        "provider": "sarvam-prism",
    }


def classify_heirloom(text: str, family_id: str | None = None) -> dict[str, Any]:
    """Classify an heirloom scan's document kind and emotional tone via Sarvam Prism."""
    clean = (text or "").strip()
    if not clean:
        return {"doc_kind": "letter", "tone": "nostalgic", "confidence": 0.0, "provider": "heuristic"}
    settings = get_settings()
    if settings.mock_ai:
        low = clean.lower()
        kind = "wedding_card" if ("शुभ विवाह" in clean or "wedding" in low or "विवाह" in clean) else "letter"
        return {
            "doc_kind": kind,
            "tone": "celebratory" if kind == "wedding_card" else "nostalgic",
            "confidence": 0.91,
            "provider": "sarvam-prism-mock",
        }
    check_and_record("prism", units=1, family_id=family_id)
    client = _get_client(timeout_s=30.0)
    response = _call_sarvam(
        lambda: client.decisions.create(
            model="sarvam-prism",
            state=clean[:12000],
            questions={
                "doc_kind": {
                    "type": "choice",
                    "instructions": "What kind of family heirloom document is this?",
                    "criteria": {
                        "letter": "Personal handwritten or typed family letter.",
                        "wedding_card": "Wedding invitation card or ceremony program.",
                        "album_page": "Photo album caption, date note, or scrapbook page.",
                        "postcard": "Short postcard or greeting card.",
                        "other": "Another historical family document.",
                    },
                },
                "tone": {
                    "type": "choice",
                    "instructions": "What is the emotional tone of this heirloom text?",
                    "criteria": {
                        "celebratory": "Joyful event, wedding, festival, or milestone.",
                        "blessing": "Warm blessings, prayers, or family wishes.",
                        "nostalgic": "Memories, news from home, or affectionate reflections.",
                        "gentle": "Tender, somber, or delicate family matter.",
                    },
                },
            },
        ),
        retries=1,
        timeout_message="Heirloom classification timed out.",
    )
    answers = getattr(response, "answers", None) or {}
    dk = _as_dict(answers.get("doc_kind"))
    tn = _as_dict(answers.get("tone"))
    return {
        "doc_kind": str(dk.get("choice") or "letter"),
        "tone": str(tn.get("choice") or "nostalgic"),
        "confidence": round(float(dk.get("confidence") or 0.0), 3),
        "provider": "sarvam-prism",
    }


# ---------------------------------------------------------------------------
# Document AI / Sarvam Vision (doc_ai.parse — letters, wedding cards, albums)
# ---------------------------------------------------------------------------

def _collect_doc_ai_text(results: Any) -> str:
    """Safely extract readable markdown/text from DocAiGetResultsResponse_Digitise."""
    chunks: list[str] = []
    documents = getattr(results, "documents", None) or []
    for doc in documents:
        pages = getattr(doc, "pages", None) or []
        for page in pages:
            pdata = _as_dict(page)
            for key in ("markdown", "md", "text", "content", "html"):
                val = pdata.get(key)
                if isinstance(val, str) and val.strip():
                    chunks.append(val.strip())
                    break
            else:
                blocks = pdata.get("blocks") or []
                b_texts = []
                for blk in blocks:
                    bd = _as_dict(blk)
                    t = bd.get("text") or bd.get("content") or ""
                    if isinstance(t, str) and t.strip():
                        b_texts.append(t.strip())
                if b_texts:
                    chunks.append("\n".join(b_texts))
    return "\n\n".join(chunks).strip()


def extract_document_text(
    path: Path,
    language: str = "hi-IN",
    family_id: str | None = None,
    poll_timeout_s: float = 120.0,
) -> dict[str, Any]:
    """Digitise an old letter, wedding card, postcard, or album note via Sarvam Vision (Document AI)."""
    import time

    settings = get_settings()
    if settings.mock_ai:
        sample_text = (
            "॥ श्री गणेशाय नमः ॥\n"
            "शुभ विवाह निमंत्रण\n\n"
            "प्रिय परिवारजन,\n"
            "आप सभी को बड़े हर्ष के साथ सूचित किया जाता है कि हमारी सुपुत्री के शुभ विवाह के अवसर पर "
            "आप सपरिवार पधारकर वर-वधू को आशीर्वाद प्रदान करें।\n\n"
            "— सस्नेह, शर्मा परिवार (1978)"
        )
        return {"job_id": "docai-mock-job", "text": sample_text, "provider": "sarvam-doc-ai-mock"}

    check_and_record("doc_ai", units=1, family_id=family_id)
    client = _get_client(timeout_s=90.0)
    raw_bytes = path.read_bytes()
    content_type_header = "image/png" if path.suffix.lower() == ".png" else "image/webp" if path.suffix.lower() == ".webp" else "image/jpeg"
    job = _call_sarvam(
        lambda: client.doc_ai.parse(
            file=[(path.name, raw_bytes, content_type_header)],
            language=language,
            output_format="md",
            content_type="mixed",
            auto_orient=True,
        ),
        retries=1,
        timeout_message="Uploading the document for scanning timed out. Please retry.",
    )
    job_id = job.job_id

    deadline = time.monotonic() + poll_timeout_s
    last_status = str(getattr(job, "status", "") or "").lower()
    consecutive_errors = 0
    while time.monotonic() < deadline:
        try:
            st = client.doc_ai.get_status(job_id=job_id)
            consecutive_errors = 0
        except Exception as exc:  # noqa: BLE001
            if _is_transient_ai_error(exc) and consecutive_errors < 3:
                consecutive_errors += 1
                time.sleep(2.0)
                continue
            if _is_transient_ai_error(exc):
                raise AppError("doc_ai_timeout", "Document scan status timed out. Please tap Retry scan.", 504) from exc
            raise
        last_status = str(getattr(st, "status", "") or "").lower()
        if last_status in {"completed", "complete", "succeeded", "success", "done"}:
            break
        if last_status in {"failed", "error", "cancelled", "canceled"}:
            err = getattr(st, "error", None)
            raise AppError("doc_ai_failed", f"Document scan failed: {err or last_status}", 502)
        time.sleep(2.0)
    else:
        raise AppError("doc_ai_timeout", f"Document scan is still processing ({last_status}). Please tap Retry scan.", 504)

    results = _call_sarvam(
        lambda: client.doc_ai.get_results(job_id=job_id, format="md"),
        retries=1,
        timeout_message="Fetching scanned text timed out. Please tap Retry scan.",
    )
    text = _collect_doc_ai_text(results)
    if not text:
        raise AppError("doc_ai_empty", "Could not read clear text from this image. Try brighter lighting or a closer crop.", 422)
    return {"job_id": job_id, "text": text, "provider": "sarvam-doc-ai"}
