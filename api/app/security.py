import hashlib
import hmac
import secrets
import time
from typing import Any

from app.config import get_settings

_EPHEMERAL_MEDIA_SECRET = secrets.token_urlsafe(32)


def new_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def tokens_match(token: str, token_hash: str) -> bool:
    return hmac.compare_digest(hash_token(token), token_hash)


def _media_secret() -> str:
    settings = get_settings()
    if settings.media_secret.strip():
        return settings.media_secret.strip()
    if settings.mock_ai and settings.mock_calls:
        return _EPHEMERAL_MEDIA_SECRET
    raise RuntimeError("MEDIA_SECRET is required when MOCK_AI or MOCK_CALLS is false.")


def is_consent_media_path(path: str) -> bool:
    normalized = path.replace("\\", "/").lower().strip("/")
    parts = [p for p in normalized.split("/") if p]
    if not parts:
        return False
    filename = parts[-1]
    # Block recorded consent audio (e.g. consent.webm, consent-abc123.webm, asker_consent.webm)
    # while allowing the public static consent prompt narration (consent_prompt*.wav).
    if filename.startswith("consent_prompt"):
        return False
    return (
        filename.startswith("consent")
        or filename.startswith("asker_consent")
        or "consent" in parts[:-1]
    )


def sign_media(path: str, expires_at: int) -> str:
    secret = _media_secret()
    payload = f"{path}:{expires_at}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def verify_media(path: str, expires_at: int, signature: str) -> bool:
    if expires_at < int(time.time()):
        return False
    expected = sign_media(path, expires_at)
    return hmac.compare_digest(expected, signature)


def public_media_url(path: str) -> str:
    settings = get_settings()
    expires_at = int(time.time()) + settings.signed_url_seconds
    signature = sign_media(path, expires_at)
    return f"{settings.api_url.rstrip('/')}/media/{path}?exp={expires_at}&sig={signature}"


def redact_log(data: dict[str, Any]) -> dict[str, Any]:
    blocked = {"transcript", "question", "translated_text", "audio", "token"}
    return {k: ("[redacted]" if k in blocked else v) for k, v in data.items()}
