import secrets

from fastapi import APIRouter, Depends

from app.auth import require_family
from app.db import get_db, new_id, utcnow
from app.models.schemas import FamilyCreate
from app.security import hash_token, new_token, public_media_url

router = APIRouter()

# Unambiguous uppercase alphabet (no 0/O/1/I) so codes are easy to read aloud.
_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def normalize_join_code(raw: str) -> str:
    return "".join(ch for ch in (raw or "").upper() if ch.isalnum())


def format_join_code(code: str) -> str:
    clean = normalize_join_code(code)
    if len(clean) == 6:
        return f"{clean[:3]}-{clean[3:]}"
    return clean


def generate_unique_join_code() -> str:
    db = get_db()
    for _ in range(25):
        candidate = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
        if not db.one("select 1 as ok from family_join_codes where code = ?", (candidate,)):
            return candidate
    raise RuntimeError("Could not generate a unique Aangan code.")


def ensure_join_code(family_id: str) -> str:
    db = get_db()
    row = db.one("select code from family_join_codes where family_id = ?", (family_id,))
    if row and row.get("code"):
        return row["code"]
    code = generate_unique_join_code()
    db.execute(
        "insert or replace into family_join_codes (family_id, code, created_at) values (?, ?, ?)",
        (family_id, code, utcnow()),
    )
    return code


@router.post("/families")
def create_family(body: FamilyCreate):
    db = get_db()
    token = new_token()
    family_id = new_id()
    member_id = new_id()
    now = utcnow()
    db.execute(
        "insert into families (id, name, access_token_hash, created_at) values (?, ?, ?, ?)",
        (family_id, body.family_name.strip(), hash_token(token), now),
    )
    db.execute(
        "insert into members (id, family_id, name, relation, language, created_at) values (?, ?, ?, ?, ?, ?)",
        (member_id, family_id, body.member_name.strip(), body.relation, body.language, now),
    )
    db.execute(
        """
        insert into member_sessions (id, family_id, member_id, token_hash, device_label, created_at)
        values (?, ?, ?, ?, ?, ?)
        """,
        (new_id(), family_id, member_id, hash_token(token), "Primary device", now),
    )
    join_code = generate_unique_join_code()
    db.execute(
        "insert into family_join_codes (family_id, code, created_at) values (?, ?, ?)",
        (family_id, join_code, now),
    )
    return {
        "family": {"id": family_id, "name": body.family_name.strip()},
        "member": {
            "id": member_id,
            "name": body.member_name.strip(),
            "relation": body.relation,
            "language": body.language,
        },
        "join_code": format_join_code(join_code),
        "access_token": token,
    }


@router.get("/me")
def me(family: dict = Depends(require_family)):
    db = get_db()
    members = db.query("select id, name, relation, language, voice_id from members where family_id = ?", (family["id"],))
    photos = db.query("select id, path, created_at from photos where family_id = ? order by created_at desc", (family["id"],))
    for photo in photos:
        photo["url"] = public_media_url(photo["path"])
    stories = db.query(
        "select id, photo_id, teller_id, question, status, title, created_at from stories where family_id = ? order by created_at desc",
        (family["id"],),
    )
    return {
        "family": {"id": family["id"], "name": family["name"]},
        "members": members,
        "photos": photos,
        "stories": stories,
    }
