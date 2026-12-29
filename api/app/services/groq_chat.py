from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from app.config import get_settings
from app.errors import AppError
from app.services.budget import check_and_record

log = logging.getLogger("adhoori.groq")

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"

_LANG_NAMES = {
    "hi-IN": "Hindi (natural conversational Hindi, light Hinglish okay)",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "bn-IN": "Bengali",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "pa-IN": "Punjabi",
    "en-IN": "warm Indian English",
}

_MOCK_REPLIES = {
    "hi-IN": "वह पल बहुत ख़ास लग रहा है! उस समय सबसे पहले आपके मन में क्या आया था? चाहे तो इसे एक छोटी बोलती तस्वीर बनाकर परिवार के साथ बाँट दें।",
    "en-IN": "That sounds like a really meaningful moment! What stood out most to you about it? Whenever you’re ready, you can save it as a speaking photo for your Aangan.",
}


def _system_prompt(user_name: str, language: str) -> str:
    lang_label = _LANG_NAMES.get(language, "warm conversational English or Hindi")
    name = (user_name or "friend").strip()
    return (
        f"You are Adhoori's warm AI Memory Companion, helping {name} think aloud, practice a family story, "
        f"or reflect when no one else is online in their Aangan.\n"
        f"Rules:\n"
        f"- Reply in {lang_label}.\n"
        f"- Keep replies short, natural, and spoken-friendly: 2 to 3 crisp sentences max (under 55 words).\n"
        f"- Be empathetic, curious, and ask ONE gentle follow-up question that helps turn their thought into a story.\n"
        f"- NEVER pretend to be a real family member, relative, or deceased person. You are clearly an AI companion."
    )


def generate_companion_reply(
    user_text: str,
    *,
    user_name: str,
    language: str = "hi-IN",
    history: list[dict[str, str]] | None = None,
    family_id: str | None = None,
) -> dict[str, Any]:
    """Generate a short spoken-friendly self-talk reply via Groq (with 5-key failover).

    Falls back to Sarvam 105B if Groq keys are unavailable or all rate-limited,
    and to a safe mock reply when MOCK_AI=true without Groq keys.
    """
    settings = get_settings()
    prompt_text = (user_text or "").strip()[:1200]
    if not prompt_text:
        raise AppError("empty_message", "Say or type something first to start talking.", 400)

    messages: list[dict[str, str]] = [{"role": "system", "content": _system_prompt(user_name, language)}]
    for item in (history or [])[-6:]:
        role = item.get("role")
        content = (item.get("content") or "").strip()[:600]
        if role in {"user", "assistant"} and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": prompt_text})

    keys = settings.groq_keys
    if settings.mock_ai and not keys:
        reply = _MOCK_REPLIES.get(language, _MOCK_REPLIES["en-IN"])
        return {"text": reply, "provider": "mock", "model": "mock-companion"}

    # Enforce daily companion turn cap before hitting external Groq keys (keeps spend strictly bounded).
    if not (settings.mock_ai and not keys):
        check_and_record("groq_companion", units=1, family_id=family_id)

    # Try Groq key pool in order (primary -> fallback -> _2 -> _3 -> _4)
    last_error = "Groq companion unavailable."
    for idx, key in enumerate(keys):
        try:
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(
                    GROQ_CHAT_URL,
                    headers={
                        "Authorization": f"Bearer {key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.groq_model or "qwen/qwen3.8-27b",
                        "messages": messages,
                        "temperature": 0.65,
                        "max_tokens": 220,
                    },
                )
            if resp.status_code in {401, 403, 429, 500, 502, 503, 504}:
                log.warning("groq key #%d returned HTTP %s; rotating", idx + 1, resp.status_code)
                last_error = f"HTTP {resp.status_code}"
                continue
            if resp.status_code >= 400:
                last_error = f"HTTP {resp.status_code}"
                log.warning("groq key #%d returned client error HTTP %s", idx + 1, resp.status_code)
                continue
            data = resp.json()
            raw_text = (data.get("choices", [{}])[0].get("message", {}).get("content") or "").strip()
            text = re.sub(r"<think>.*?</think>", "", raw_text, flags=re.S).strip()
            if text:
                return {"text": text, "provider": "groq", "model": settings.groq_model or "qwen/qwen3.8-27b"}
            last_error = "Empty response from Groq"
        except httpx.TimeoutException:
            log.warning("groq key #%d timed out; rotating", idx + 1)
            last_error = "Groq request timed out"
        except Exception as exc:  # noqa: BLE001
            log.warning("groq key #%d failed (%s); rotating", idx + 1, type(exc).__name__)
            last_error = type(exc).__name__

    # Graceful fallback to Sarvam 105B when not in mock mode
    if not settings.mock_ai and settings.sarvam_api_key:
        try:
            from app.services import sarvam

            check_and_record("llm_cmd", units=1, family_id=family_id)
            sc = sarvam._get_client(timeout_s=35.0)
            resp = sarvam._call_sarvam(
                lambda: sc.chat.completions_v2(
                    model="sarvam-105b-conversations",
                    messages=messages,
                    temperature=0.6,
                    max_tokens=180,
                ),
                retries=0,
                timeout_message="Companion reply timed out.",
            )
            text = (resp.choices[0].message.content or "").strip()
            if text:
                return {"text": text, "provider": "sarvam", "model": "sarvam-105b-conversations"}
        except Exception as exc:  # noqa: BLE001
            log.warning("sarvam companion fallback failed: %s", exc)

    if settings.mock_ai:
        reply = _MOCK_REPLIES.get(language, _MOCK_REPLIES["en-IN"])
        return {"text": reply, "provider": "mock", "model": "mock-companion"}

    raise AppError("companion_unavailable", f"AI Companion is busy right now ({last_error}). Please try again shortly.", 503)
