from datetime import datetime, timezone

from fastapi import Depends, Header

from app.db import get_db
from app.errors import AppError
from app.security import hash_token


def _is_expired(value: str | None) -> bool:
    if not value:
        return False
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt < datetime.now(timezone.utc)


def require_auth(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError("unauthorized", "Sign in with your family token.", 401)
    token = authorization.split(" ", 1)[1].strip()
    token_hash = hash_token(token)
    db = get_db()

    # 1. Check per-member device session first.
    session = db.one("select * from member_sessions where token_hash = ?", (token_hash,))
    if session:
        if session.get("revoked_at") or _is_expired(session.get("expires_at")):
            raise AppError("unauthorized", "This device session has been signed out.", 401)
        family = db.one("select * from families where id = ?", (session["family_id"],))
        member = db.one("select * from members where id = ?", (session["member_id"],))
        if not family or not member:
            raise AppError("unauthorized", "This session is no longer valid.", 401)
        return {"family": family, "member": member, "session_id": session["id"]}

    # 2. Backward-compatible fallback: legacy family creator token.
    family = db.one("select * from families where access_token_hash = ?", (token_hash,))
    if not family:
        raise AppError("unauthorized", "This family session is not valid.", 401)
    member = db.one(
        "select * from members where family_id = ? order by created_at asc",
        (family["id"],),
    )
    if not member:
        raise AppError("unauthorized", "No member found for this family.", 401)
    return {"family": family, "member": member, "session_id": None}


def require_family(auth: dict = Depends(require_auth)) -> dict:
    return auth["family"]


def require_member(auth: dict = Depends(require_auth)) -> dict:
    return auth


def elder_link_or_404(token: str) -> dict:
    row = get_db().one("select * from elder_links where token_hash = ?", (hash_token(token),))
    if not row or row.get("revoked_at"):
        raise AppError("not_found", "This story link is no longer valid.", 404)
    if _is_expired(row["expires_at"]):
        raise AppError("expired", "This story link has expired.", 410)
    return row
