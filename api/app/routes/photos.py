from fastapi import APIRouter, Depends, File, UploadFile

from app.auth import require_family
from app.db import get_db, new_id, utcnow
from app.errors import AppError
from app.models.schemas import TagCreate
from app.security import public_media_url
from app.storage import check_image, get_storage

router = APIRouter()


@router.post("/photos")
async def upload_photo(file: UploadFile = File(...), family: dict = Depends(require_family)):
    data = await file.read()
    check_image(file.content_type, len(data))
    photo_id = new_id()
    ext = "jpg"
    if file.content_type == "image/png":
        ext = "png"
    elif file.content_type == "image/webp":
        ext = "webp"
    path = f"{family['id']}/photos/{photo_id}.{ext}"
    get_storage().save(path, data)
    get_db().execute(
        "insert into photos (id, family_id, path, created_at) values (?, ?, ?, ?)",
        (photo_id, family["id"], path, utcnow()),
    )
    return {"id": photo_id, "url": public_media_url(path)}


@router.get("/photos/{photo_id}")
def get_photo(photo_id: str, family: dict = Depends(require_family)):
    db = get_db()
    photo = db.one("select * from photos where id = ? and family_id = ?", (photo_id, family["id"]))
    if not photo:
        raise AppError("not_found", "Photo not found.", 404)
    tags = db.query(
        """
        select tags.id, tags.x, tags.y, tags.member_id, members.name, members.relation, members.language
        from tags join members on members.id = tags.member_id
        where tags.photo_id = ?
        """,
        (photo_id,),
    )
    stories = db.query(
        "select id, teller_id, status, title, question from stories where photo_id = ? order by created_at desc",
        (photo_id,),
    )
    return {
        "id": photo["id"],
        "url": public_media_url(photo["path"]),
        "tags": tags,
        "stories": stories,
        "family_name": family["name"],
    }


@router.post("/photos/{photo_id}/tags")
def tag_person(photo_id: str, body: TagCreate, family: dict = Depends(require_family)):
    db = get_db()
    photo = db.one("select * from photos where id = ? and family_id = ?", (photo_id, family["id"]))
    if not photo:
        raise AppError("not_found", "Photo not found.", 404)
    member_id = body.member_id
    if member_id:
        member = db.one("select * from members where id = ? and family_id = ?", (member_id, family["id"]))
        if not member:
            raise AppError("not_found", "Family member not found.", 404)
    else:
        if not body.name or not body.name.strip():
            raise AppError("validation_error", "Please enter a name for this person.")
        member_id = new_id()
        db.execute(
            "insert into members (id, family_id, name, relation, language, created_at) values (?, ?, ?, ?, ?, ?)",
            (member_id, family["id"], body.name.strip(), body.relation.strip(), body.language, utcnow()),
        )
    tag_id = new_id()
    db.execute(
        "insert into tags (id, photo_id, member_id, x, y, created_at) values (?, ?, ?, ?, ?, ?)",
        (tag_id, photo_id, member_id, body.x, body.y, utcnow()),
    )
    member = db.one("select id, name, relation, language from members where id = ?", (member_id,))
    return {"id": tag_id, "x": body.x, "y": body.y, "member": member}
