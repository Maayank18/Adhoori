from __future__ import annotations

import hashlib
from datetime import datetime, timezone

from fastapi import APIRouter, Depends

from app.auth import require_member
from app.db import get_db, loads
from app.security import public_media_url

router = APIRouter()


def can_view_memory(memory: dict, viewer_id: str, family_id: str) -> bool:
    if memory["family_id"] != family_id:
        return False
    if memory["author_id"] == viewer_id:
        return True
    vis = memory.get("visibility") or "private"
    if vis == "private":
        return False
    if vis == "all":
        return True
    db = get_db()
    if vis == "selected":
        row = db.one(
            "select 1 as ok from memory_visibility where memory_id = ? and member_id = ?",
            (memory["id"], viewer_id),
        )
        return bool(row)
    if vis == "circle":
        allowed = set(loads(memory.get("allowed_circles_json"), []) or [])
        edge = db.one(
            "select circle from relationships where from_member_id = ? and to_member_id = ?",
            (memory["author_id"], viewer_id),
        )
        if edge and edge["circle"] in allowed:
            return True
        # Implicitly allow founder/family members if 'family' circle is enabled and no explicit edge exists yet.
        if "family" in allowed and not edge:
            viewer = db.one("select relation from members where id = ?", (viewer_id,))
            if viewer and (viewer.get("relation") or "").lower() not in {"friend", "friends", "other", "others"}:
                return True
        return False
    return False


@router.get("/home")
def home_hub(auth: dict = Depends(require_member)):
    family = auth["family"]
    me = auth["member"]
    me_id = me["id"]
    fid = family["id"]
    db = get_db()

    members = db.query("select id, name, relation, language from members where family_id = ?", (fid,))
    by_member = {m["id"]: m for m in members}
    photos = db.query("select id, path, created_at from photos where family_id = ? order by created_at desc", (fid,))
    photo_urls = {p["id"]: public_media_url(p["path"]) for p in photos}
    for p in photos:
        p["url"] = photo_urls[p["id"]]

    stories = db.query(
        """
        select id, photo_id, asker_id, teller_id, question, status, title, follow_up, created_at
        from stories
        where family_id = ?
        order by created_at desc
        """,
        (fid,),
    )
    for s in stories:
        s["photo_url"] = photo_urls.get(s["photo_id"])
        s["teller_name"] = (by_member.get(s["teller_id"]) or {}).get("name", "")
        s["asker_name"] = (by_member.get(s["asker_id"]) or {}).get("name", "")

    questions_for_me = [s for s in stories if s["teller_id"] == me_id and s["status"] == "ASKED"]
    interval_stories = [
        s for s in stories if s["status"] in {"ADHOORI", "CALLING"} and (s["asker_id"] == me_id or s["teller_id"] == me_id)
    ]
    processing_stories = [
        s for s in stories if s["status"] in {"RECORDED", "PROCESSING", "FAILED"} and (s["asker_id"] == me_id or s["teller_id"] == me_id)
    ]
    completed_stories = [
        s for s in stories if s["status"] == "COMPLETE" and (s["asker_id"] == me_id or s["teller_id"] == me_id)
    ]

    all_memories = db.query(
        "select * from memories where family_id = ? order by created_at desc",
        (fid,),
    )
    heard_rows = db.query(
        "select memory_id, heard_at from memory_visibility where member_id = ? and heard_at is not null",
        (me_id,),
    )
    heard_ids = {r["memory_id"] for r in heard_rows}
    visible_memories = []
    for m in all_memories:
        if not can_view_memory(m, me_id, fid):
            continue
        visible_memories.append(
            {
                "id": m["id"],
                "title": m["title"],
                "kind": m["kind"],
                "status": m["status"],
                "author_id": m["author_id"],
                "author_name": (by_member.get(m["author_id"]) or {}).get("name", ""),
                "photo_url": photo_urls.get(m["photo_id"]),
                "visibility": m["visibility"],
                "heard": m["id"] in heard_ids,
                "created_at": m["created_at"],
            }
        )

    new_memories = [m for m in visible_memories if m["author_id"] != me_id and not m["heard"]][:6]

    # Memory of the day: deterministic daily pick among open/complete visible memories.
    day_pool = [m for m in visible_memories if m["kind"] == "open" or m["status"] == "COMPLETE"]
    memory_of_the_day = None
    if day_pool:
        day_key = datetime.now(timezone.utc).strftime("%Y-%m-%d") + me_id
        idx = int(hashlib.sha256(day_key.encode()).hexdigest(), 16) % len(day_pool)
        memory_of_the_day = day_pool[idx]

    # Replies received on my memories or stories.
    my_memory_ids = {m["id"] for m in visible_memories if m["author_id"] == me_id}
    my_story_ids = {s["id"] for s in stories if s["asker_id"] == me_id or s["teller_id"] == me_id}
    raw_replies = db.query(
        "select * from replies where family_id = ? and author_id != ? order by created_at desc limit 30",
        (fid, me_id),
    )
    recent_replies = []
    for r in raw_replies:
        if (r["target_type"] == "memory" and r["target_id"] in my_memory_ids) or (
            r["target_type"] == "story" and r["target_id"] in my_story_ids
        ):
            recent_replies.append(
                {
                    "id": r["id"],
                    "target_type": r["target_type"],
                    "target_id": r["target_id"],
                    "kind": r["kind"],
                    "text_content": r["text_content"],
                    "reaction": r["reaction"],
                    "author_name": (by_member.get(r["author_id"]) or {}).get("name", ""),
                    "created_at": r["created_at"],
                }
            )
            if len(recent_replies) >= 6:
                break

    unread = db.one(
        "select count(*) as total from notifications where member_id = ? and read_at is null",
        (me_id,),
    )

    return {
        "family": {"id": fid, "name": family["name"]},
        "me": {
            "id": me_id,
            "name": me["name"],
            "relation": me["relation"],
            "language": me["language"],
        },
        "memory_of_the_day": memory_of_the_day,
        "questions_for_me": questions_for_me[:6],
        "new_memories": new_memories,
        "interval_stories": interval_stories[:6],
        "processing_stories": processing_stories[:4],
        "completed_stories": completed_stories[:6],
        "recent_replies": recent_replies,
        "photos": photos[:10],
        "unread_notifications": int(unread["total"] or 0) if unread else 0,
    }
