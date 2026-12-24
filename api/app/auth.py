from fastapi import Header

from app.db import get_db
from app.errors import AppError
from app.security import hash_token


def require_family(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError("unauthorized", "Sign in with your family token.", 401)
    token = authorization.split(" ", 1)[1].strip()
    family = get_db().one("select * from families where access_token_hash = ?", (hash_token(token),))
    if not family:
        raise AppError("unauthorized", "This family session is not valid.", 401)
    return family


def elder_link_or_404(token: str) -> dict:
    from datetime import datetime, timezone

    row = get_db().one("select * from elder_links where token_hash = ?", (hash_token(token),))
    if not row or row.get("revoked_at"):
        raise AppError("not_found", "This story link is no longer valid.", 404)
    expires = datetime.fromisoformat(row["expires_at"])
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        raise AppError("expired", "This story link has expired.", 410)
    return row
