import hashlib
import hmac
import secrets
import time
from typing import Any

from app.config import get_settings


def new_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def tokens_match(token: str, token_hash: str) -> bool:
    return hmac.compare_digest(hash_token(token), token_hash)


def sign_media(path: str, expires_at: int) -> str:
    secret = get_settings().api_url + get_settings().app_url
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
