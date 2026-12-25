from fastapi import APIRouter, Depends

from app.auth import require_family
from app.db import get_db, new_id, utcnow
from app.models.schemas import FamilyCreate
from app.security import hash_token, new_token, public_media_url

router = APIRouter()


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
    return {
        "family": {"id": family_id, "name": body.family_name.strip()},
        "member": {
            "id": member_id,
            "name": body.member_name.strip(),
            "relation": body.relation,
            "language": body.language,
        },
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
