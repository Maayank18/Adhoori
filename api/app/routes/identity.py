from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth import require_member
from app.config import get_settings
from app.db import get_db, new_id, utcnow
from app.errors import AppError
from app.routes.families import (
    ensure_join_code,
    format_join_code,
    generate_unique_join_code,
    normalize_join_code,
)
from app.security import hash_token, new_token

router = APIRouter()

VALID_CIRCLES = {"family", "friends", "others"}


class FamilyJoinRequest(BaseModel):
    code: str = Field(min_length=4, max_length=16)
    member_name: str = Field(min_length=1, max_length=80)
    relation: str = Field(default="family", max_length=60)
    language: str = "hi-IN"
    circle: str = "family"
    device_label: str = Field(default="Joined device", max_length=80)


class PairRequest(BaseModel):
    code: str = Field(min_length=6, max_length=12)
    device_label: str = Field(default="Second device", max_length=80)


class InviteCreate(BaseModel):
    circle: str = "family"
    relation_label: str = Field(default="", max_length=60)
    target_member_id: str | None = None
    expires_hours: int = Field(default=168, ge=1, le=720)


class InviteAccept(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    language: str = "hi-IN"
    device_label: str = Field(default="Invited device", max_length=80)


def _normalize_circle(value: str) -> str:
    clean = (value or "family").strip().lower()
    return clean if clean in VALID_CIRCLES else "family"


def _is_expired(value: str | None) -> bool:
    if not value:
        return True
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt < datetime.now(timezone.utc)


def _upsert_edge(family_id: str, a: str, b: str, circle: str, label: str) -> None:
    if a == b:
        return
    db = get_db()
    existing = db.one(
        "select id from relationships where from_member_id = ? and to_member_id = ?",
        (a, b),
    )
    if existing:
        db.execute(
            "update relationships set circle = ?, relation_label = ? where id = ?",
            (circle, label, existing["id"]),
        )
    else:
        db.execute(
            """
            insert into relationships (id, family_id, from_member_id, to_member_id, circle, relation_label, created_at)
            values (?, ?, ?, ?, ?, ?, ?)
            """,
            (new_id(), family_id, a, b, circle, label, utcnow()),
        )


def _notify(family_id: str, member_id: str, kind: str, title: str, body: str, target_route: str, actor_id: str | None = None) -> None:
    if actor_id and actor_id == member_id:
        return
    get_db().execute(
        """
        insert into notifications (id, family_id, member_id, kind, title, body, target_route, actor_id, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (new_id(), family_id, member_id, kind, title, body, target_route, actor_id, utcnow()),
    )


@router.post("/auth/pair-code")
def create_pair_code(auth: dict = Depends(require_member)):
    member = auth["member"]
    code = f"{secrets.randbelow(1_000_000):06d}"
    expires = (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()
    get_db().execute(
        "insert into device_pairings (id, member_id, code_hash, expires_at, created_at) values (?, ?, ?, ?, ?)",
        (new_id(), member["id"], hash_token(code), expires, utcnow()),
    )
    return {"code": code, "expires_at": expires, "ttl_minutes": 15}


@router.get("/families/join-code")
def get_join_code(auth: dict = Depends(require_member)):
    family = auth["family"]
    code = ensure_join_code(family["id"])
    formatted = format_join_code(code)
    app_url = get_settings().app_url.rstrip("/")
    msg = f"Join {family['name']} on Adhoori! Open {app_url}, tap 'Join Aangan', and enter code: {formatted}"
    return {
        "family_name": family["name"],
        "code": code,
        "formatted_code": formatted,
        "whatsapp_url": f"https://wa.me/?text={quote(msg)}",
    }


@router.post("/families/join-code/rotate")
def rotate_join_code(auth: dict = Depends(require_member)):
    family = auth["family"]
    db = get_db()
    new_code = generate_unique_join_code()
    now = utcnow()
    existing = db.one("select family_id from family_join_codes where family_id = ?", (family["id"],))
    if existing:
        db.execute(
            "update family_join_codes set code = ?, rotated_at = ? where family_id = ?",
            (new_code, now, family["id"]),
        )
    else:
        db.execute(
            "insert into family_join_codes (family_id, code, created_at, rotated_at) values (?, ?, ?, ?)",
            (family["id"], new_code, now, now),
        )
    formatted = format_join_code(new_code)
    app_url = get_settings().app_url.rstrip("/")
    msg = f"Join {family['name']} on Adhoori! Open {app_url}, tap 'Join Aangan', and enter code: {formatted}"
    return {
        "family_name": family["name"],
        "code": new_code,
        "formatted_code": formatted,
        "whatsapp_url": f"https://wa.me/?text={quote(msg)}",
    }


@router.post("/families/join")
def join_family_by_code(body: FamilyJoinRequest):
    clean_code = normalize_join_code(body.code)
    if len(clean_code) != 6:
        raise AppError("invalid_code", "Please enter the 6-character Aangan code (e.g. K7M-4P9).", 400)
    db = get_db()
    row = db.one("select family_id from family_join_codes where code = ?", (clean_code,))
    if not row:
        raise AppError("invalid_code", "No Aangan matches that code. Double-check or ask for the latest code.", 404)
    family = db.one("select id, name from families where id = ?", (row["family_id"],))
    if not family:
        raise AppError("not_found", "This Aangan no longer exists.", 404)

    circle = _normalize_circle(body.circle)
    relation_label = body.relation.strip() or circle
    name = body.member_name.strip()
    if not name:
        raise AppError("missing_name", "Please enter your name.", 400)

    now = utcnow()
    member_id = new_id()
    token = new_token()
    session_id = new_id()

    existing_members = db.query("select id, name from members where family_id = ?", (family["id"],))
    db.execute(
        "insert into members (id, family_id, name, relation, language, created_at) values (?, ?, ?, ?, ?, ?)",
        (member_id, family["id"], name, relation_label, body.language, now),
    )
    db.execute(
        """
        insert into member_sessions (id, family_id, member_id, token_hash, device_label, created_at)
        values (?, ?, ?, ?, ?, ?)
        """,
        (session_id, family["id"], member_id, hash_token(token), body.device_label.strip() or "Joined device", now),
    )

    for other in existing_members:
        _upsert_edge(family["id"], other["id"], member_id, circle, relation_label)
        _upsert_edge(family["id"], member_id, other["id"], circle, "")
        _notify(
            family["id"],
            other["id"],
            "member_joined",
            f"{name} joined your Aangan",
            f"A new glowing door just appeared in {family['name']}.",
            f"/aangan/{member_id}",
            actor_id=member_id,
        )

    return {
        "access_token": token,
        "session_id": session_id,
        "family": {"id": family["id"], "name": family["name"]},
        "member": {
            "id": member_id,
            "name": name,
            "relation": relation_label,
            "language": body.language,
        },
        "join_code": format_join_code(clean_code),
    }


@router.post("/auth/pair")
def redeem_pair_code(body: PairRequest):
    code = "".join(ch for ch in body.code if ch.isdigit())
    if len(code) != 6:
        raise AppError("invalid_code", "Enter the 6-digit pairing code.", 400)
    db = get_db()
    row = db.one("select * from device_pairings where code_hash = ?", (hash_token(code),))
    if not row or row.get("used_at") or _is_expired(row.get("expires_at")):
        raise AppError("invalid_code", "This pairing code is invalid or expired.", 400)
    member = db.one("select * from members where id = ?", (row["member_id"],))
    if not member:
        raise AppError("not_found", "Member not found.", 404)
    family = db.one("select * from families where id = ?", (member["family_id"],))
    if not family:
        raise AppError("not_found", "Family not found.", 404)

    db.execute("update device_pairings set used_at = ? where id = ?", (utcnow(), row["id"]))
    token = new_token()
    session_id = new_id()
    db.execute(
        """
        insert into member_sessions (id, family_id, member_id, token_hash, device_label, created_at)
        values (?, ?, ?, ?, ?, ?)
        """,
        (session_id, family["id"], member["id"], hash_token(token), body.device_label.strip() or "Second device", utcnow()),
    )
    return {
        "access_token": token,
        "session_id": session_id,
        "family": {"id": family["id"], "name": family["name"]},
        "member": {
            "id": member["id"],
            "name": member["name"],
            "relation": member["relation"],
            "language": member["language"],
        },
    }


@router.get("/auth/sessions")
def list_sessions(auth: dict = Depends(require_member)):
    member = auth["member"]
    rows = get_db().query(
        """
        select id, device_label, created_at, revoked_at
        from member_sessions
        where member_id = ? and revoked_at is null
        order by created_at desc
        """,
        (member["id"],),
    )
    return {
        "current_session_id": auth.get("session_id"),
        "sessions": rows,
    }


@router.delete("/auth/sessions/{session_id}")
def revoke_session(session_id: str, auth: dict = Depends(require_member)):
    member = auth["member"]
    db = get_db()
    row = db.one(
        "select id from member_sessions where id = ? and member_id = ?",
        (session_id, member["id"]),
    )
    if not row:
        raise AppError("not_found", "Device session not found.", 404)
    db.execute("update member_sessions set revoked_at = ? where id = ?", (utcnow(), session_id))
    return {"ok": True}


@router.post("/invites")
def create_invite(body: InviteCreate, auth: dict = Depends(require_member)):
    family = auth["family"]
    inviter = auth["member"]
    circle = _normalize_circle(body.circle)
    db = get_db()
    target_id = body.target_member_id
    if target_id:
        target = db.one("select id from members where id = ? and family_id = ?", (target_id, family["id"]))
        if not target:
            raise AppError("not_found", "Target member not found.", 404)

    token = new_token()
    expires = (datetime.now(timezone.utc) + timedelta(hours=body.expires_hours)).isoformat()
    invite_id = new_id()
    db.execute(
        """
        insert into invites (id, family_id, inviter_id, token_hash, circle, relation_label, target_member_id, expires_at, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            invite_id,
            family["id"],
            inviter["id"],
            hash_token(token),
            circle,
            body.relation_label.strip(),
            target_id,
            expires,
            utcnow(),
        ),
    )
    settings = get_settings()
    link = f"{settings.app_url.rstrip('/')}/invite/{token}"
    wa_text = quote(f"{inviter['name']} invited you to join {family['name']} on Adhoori: {link}")
    return {
        "id": invite_id,
        "token": token,
        "invite_link": link,
        "whatsapp_url": f"https://wa.me/?text={wa_text}",
        "circle": circle,
        "expires_at": expires,
    }


@router.get("/invites/{token}")
def preview_invite(token: str):
    db = get_db()
    invite = db.one("select * from invites where token_hash = ?", (hash_token(token),))
    if not invite or invite.get("revoked_at"):
        raise AppError("not_found", "This invite link is no longer valid.", 404)
    if invite.get("accepted_by_id"):
        raise AppError("already_used", "This invite link has already been used.", 410)
    if _is_expired(invite.get("expires_at")):
        raise AppError("expired", "This invite link has expired.", 410)
    family = db.one("select name from families where id = ?", (invite["family_id"],))
    inviter = db.one("select name from members where id = ?", (invite["inviter_id"],))
    target = (
        db.one("select name, language from members where id = ?", (invite["target_member_id"],))
        if invite.get("target_member_id")
        else None
    )
    return {
        "family_name": family["name"] if family else "",
        "inviter_name": inviter["name"] if inviter else "",
        "circle": invite["circle"],
        "relation_label": invite["relation_label"],
        "target_name": target["name"] if target else None,
        "target_language": target["language"] if target else "hi-IN",
    }


@router.post("/invites/{token}/accept")
def accept_invite(token: str, body: InviteAccept):
    db = get_db()
    invite = db.one("select * from invites where token_hash = ?", (hash_token(token),))
    if not invite or invite.get("revoked_at"):
        raise AppError("not_found", "This invite link is no longer valid.", 404)
    if invite.get("accepted_by_id"):
        raise AppError("already_used", "This invite link has already been used.", 410)
    if _is_expired(invite.get("expires_at")):
        raise AppError("expired", "This invite link has expired.", 410)

    family = db.one("select * from families where id = ?", (invite["family_id"],))
    if not family:
        raise AppError("not_found", "Family not found.", 404)

    now = utcnow()
    if invite.get("target_member_id"):
        member_id = invite["target_member_id"]
        db.execute(
            "update members set name = ?, language = ? where id = ?",
            (body.name.strip(), body.language, member_id),
        )
    else:
        member_id = new_id()
        db.execute(
            "insert into members (id, family_id, name, relation, language, created_at) values (?, ?, ?, ?, ?, ?)",
            (member_id, family["id"], body.name.strip(), invite["relation_label"] or invite["circle"], body.language, now),
        )

    # Create symmetric relationship edge in the Aangan mesh.
    circle = _normalize_circle(invite["circle"])
    _upsert_edge(family["id"], invite["inviter_id"], member_id, circle, invite["relation_label"] or circle)
    _upsert_edge(family["id"], member_id, invite["inviter_id"], circle, "")

    session_token = new_token()
    session_id = new_id()
    db.execute(
        """
        insert into member_sessions (id, family_id, member_id, token_hash, device_label, created_at)
        values (?, ?, ?, ?, ?, ?)
        """,
        (session_id, family["id"], member_id, hash_token(session_token), body.device_label.strip() or "Invited device", now),
    )
    db.execute("update invites set accepted_by_id = ? where id = ?", (member_id, invite["id"]))

    _notify(
        family["id"],
        invite["inviter_id"],
        "invite_accepted",
        f"{body.name.strip()} joined your Aangan",
        f"Added to your {circle} circle.",
        f"/aangan/{member_id}",
        actor_id=member_id,
    )

    member = db.one("select id, name, relation, language from members where id = ?", (member_id,))
    return {
        "access_token": session_token,
        "session_id": session_id,
        "family": {"id": family["id"], "name": family["name"]},
        "member": member,
    }
