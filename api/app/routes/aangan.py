from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth import require_member
from app.db import get_db, new_id, utcnow
from app.errors import AppError
from app.routes.home import can_view_memory
from app.security import public_media_url

router = APIRouter()

VALID_CIRCLES = {"family", "friends", "others"}


class RelationshipUpdate(BaseModel):
    circle: str = "family"
    relation_label: str = Field(default="", max_length=60)


def _infer_circle(relation: str) -> str:
    low = (relation or "").lower()
    if "friend" in low:
        return "friends"
    if any(w in low for w in ("other", "neighbour", "neighbor", "colleague", "teacher")):
        return "others"
    return "family"


@router.get("/aangan/mesh")
def aangan_mesh(auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    me_id = me["id"]
    fid = family["id"]

    members = db.query("select id, name, relation, language from members where family_id = ? order by created_at asc", (fid,))
    edges = db.query("select to_member_id, circle, relation_label from relationships where from_member_id = ?", (me_id,))
    edge_by_to = {e["to_member_id"]: e for e in edges}

    heard_rows = db.query(
        "select memory_id from memory_visibility where member_id = ? and heard_at is not null",
        (me_id,),
    )
    heard_ids = {r["memory_id"] for r in heard_rows}
    all_memories = db.query("select * from memories where family_id = ?", (fid,))
    stories = db.query(
        "select id, asker_id, teller_id, status from stories where family_id = ?",
        (fid,),
    )

    nodes = []
    for m in members:
        if m["id"] == me_id:
            continue
        edge = edge_by_to.get(m["id"])
        circle = edge["circle"] if edge and edge["circle"] in VALID_CIRCLES else _infer_circle(m["relation"])
        label = (edge["relation_label"] if edge and edge.get("relation_label") else m["relation"]) or circle

        visible_from = [mem for mem in all_memories if mem["author_id"] == m["id"] and can_view_memory(mem, me_id, fid)]
        unheard = sum(1 for mem in visible_from if mem["id"] not in heard_ids)
        waiting = sum(
            1
            for s in stories
            if s["status"] in {"ADHOORI", "CALLING"}
            and ((s["teller_id"] == m["id"] and s["asker_id"] == me_id) or (s["asker_id"] == m["id"] and s["teller_id"] == me_id))
        )
        pending_q = sum(
            1
            for s in stories
            if s["status"] == "ASKED" and s["teller_id"] == me_id and s["asker_id"] == m["id"]
        )
        glow_count = unheard + waiting + pending_q

        nodes.append(
            {
                "id": m["id"],
                "name": m["name"],
                "relation": label,
                "language": m["language"],
                "circle": circle,
                "memory_count": len(visible_from),
                "unheard_memories": unheard,
                "waiting_stories": waiting,
                "pending_questions": pending_q,
                "glow_count": glow_count,
                "glow": glow_count > 0,
            }
        )

    unread = db.one("select count(*) as total from notifications where member_id = ? and read_at is null", (me_id,))
    return {
        "family_name": family["name"],
        "me": {"id": me_id, "name": me["name"], "relation": me["relation"], "language": me["language"]},
        "nodes": nodes,
        "unread_notifications": int(unread["total"] or 0) if unread else 0,
    }


@router.put("/aangan/relationships/{member_id}")
def update_relationship(member_id: str, body: RelationshipUpdate, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    if member_id == me["id"]:
        raise AppError("invalid_target", "You cannot update your relationship with yourself.", 400)
    target = db.one("select id from members where id = ? and family_id = ?", (member_id, family["id"]))
    if not target:
        raise AppError("not_found", "Person not found in your Aangan.", 404)
    circle = body.circle.strip().lower()
    if circle not in VALID_CIRCLES:
        raise AppError("invalid_circle", "Circle must be family, friends, or others.", 400)
    existing = db.one(
        "select id from relationships where from_member_id = ? and to_member_id = ?",
        (me["id"], member_id),
    )
    if existing:
        db.execute(
            "update relationships set circle = ?, relation_label = ? where id = ?",
            (circle, body.relation_label.strip(), existing["id"]),
        )
    else:
        db.execute(
            """
            insert into relationships (id, family_id, from_member_id, to_member_id, circle, relation_label, created_at)
            values (?, ?, ?, ?, ?, ?, ?)
            """,
            (new_id(), family["id"], me["id"], member_id, circle, body.relation_label.strip(), utcnow()),
        )
    return {"ok": True, "circle": circle, "relation_label": body.relation_label.strip()}


@router.get("/aangan/rooms/{member_id}")
def person_room(member_id: str, auth: dict = Depends(require_member)):
    db = get_db()
    family = auth["family"]
    me = auth["member"]
    fid = family["id"]
    person = db.one("select id, name, relation, language from members where id = ? and family_id = ?", (member_id, fid))
    if not person:
        raise AppError("not_found", "Person not found in your Aangan.", 404)

    edge = db.one(
        "select circle, relation_label from relationships where from_member_id = ? and to_member_id = ?",
        (me["id"], member_id),
    )
    circle = edge["circle"] if edge and edge["circle"] in VALID_CIRCLES else _infer_circle(person["relation"])
    relation_label = (edge["relation_label"] if edge and edge.get("relation_label") else person["relation"]) or circle

    photos = {p["id"]: public_media_url(p["path"]) for p in db.query("select id, path from photos where family_id = ?", (fid,))}
    heard_ids = {
        r["memory_id"]
        for r in db.query("select memory_id from memory_visibility where member_id = ? and heard_at is not null", (me["id"],))
    }

    memories = []
    for m in db.query("select * from memories where family_id = ? and author_id = ? order by created_at desc", (fid, member_id)):
        if not can_view_memory(m, me["id"], fid):
            continue
        memories.append(
            {
                "id": m["id"],
                "title": m["title"],
                "kind": m["kind"],
                "status": m["status"],
                "photo_url": photos.get(m["photo_id"]),
                "heard": m["id"] in heard_ids,
                "created_at": m["created_at"],
            }
        )

    shared_stories = db.query(
        """
        select id, photo_id, asker_id, teller_id, title, question, status, created_at
        from stories
        where family_id = ? and (
          (asker_id = ? and teller_id = ?) or (asker_id = ? and teller_id = ?)
        )
        order by created_at desc
        """,
        (fid, me["id"], member_id, member_id, me["id"]),
    )
    for s in shared_stories:
        s["photo_url"] = photos.get(s["photo_id"])

    call_story = next((s for s in shared_stories if s["status"] in {"ADHOORI", "CALLING"}), None)
    unread = db.one("select count(*) as total from notifications where member_id = ? and read_at is null", (me["id"],))

    return {
        "person": {
            "id": person["id"],
            "name": person["name"],
            "relation": relation_label,
            "language": person["language"],
            "circle": circle,
        },
        "memories": memories,
        "shared_stories": shared_stories,
        "call_story_id": call_story["id"] if call_story else None,
        "unread_notifications": int(unread["total"] or 0) if unread else 0,
    }
