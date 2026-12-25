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


def _client():
    settings = get_settings()
    if not settings.sarvam_api_key:
        raise AppError("missing_key", "SARVAM_API_KEY is not configured.", 500)
    from sarvamai import SarvamAI

    return SarvamAI(api_subscription_key=settings.sarvam_api_key)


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

    client = _client()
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
    with path.open("rb") as handle:
        response = client.speech_to_text.transcribe(file=handle, **kwargs)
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

    client = _client()
    chunks = _chunk_text(protected, TRANSLATE_LIMIT)
    check_and_record("translate", units=len(protected), family_id=family_id)
    out: list[str] = []
    for chunk in chunks:
        response = client.text.translate(
            input=chunk,
            source_language_code=source,
            target_language_code=target,
            model="sarvam-translate:v1",
        )
        out.append(response.translated_text)
    translated = " ".join(out).strip()
    for token, name in placeholders.items():
        translated = translated.replace(token, name)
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
    client = _client()
    prompt = CUT_PROMPT + "\n\n" + numbered_sentences_prompt(sentences)
    last_error = "Cut model did not return JSON."
    for _ in range(2):
        check_and_record("llm_cut", units=1, family_id=family_id)
        response = client.chat.completions_v2(
            model="sarvam-105b",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.2,
            reasoning_effort="low",
            max_tokens=600,
            response_format={"type": "json_object"},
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
    client = _client()
    speaker = _narrator_for(language)
    response = client.text_to_speech.convert(
        text=bounded,
        language_code=language if language in _BULBUL_LANGS else "hi-IN",
        model="bulbul:v4-flash",
        speaker=speaker,
        speech_sample_rate=16000,
        output_audio_codec="wav",
        enable_cached_responses=True,
    )
    dest.write_bytes(base64.b64decode(response.audios[0]))
    return dest


def create_voice(clip: Path, name: str, language: str, family_id: str | None = None) -> str:
    settings = get_settings()
    if settings.mock_ai:
        return "svc-mock-voice"
    check_and_record("voice_create", units=1, family_id=family_id)
    client = _client()
    with clip.open("rb") as handle:
        created = client.voice_cloning.create_voice(
            file=handle,
            name=name[:100],
            language=language,
            remove_background_noise=True,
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
    client = _client()
    chunks = _chunk_text(bounded, CLONE_LIMIT)
    parts: list[Path] = []
    for i, chunk in enumerate(chunks):
        response = client.voice_cloning.convert(
            voice_id=voice_id,
            text=chunk,
            language_code=language,
            enable_qc=True,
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
    client = _client()
    client.voice_cloning.delete_voice(voice_id=voice_id)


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
    client = _client()
    response = client.chat.completions_v2(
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
