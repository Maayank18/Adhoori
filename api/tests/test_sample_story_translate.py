from __future__ import annotations

from app.db import get_db, new_id, utcnow


def test_sample_translate_returns_hi_ta_and_validates_lang(client):
    hi = client.post("/sample/translate", json={"language": "hi-IN"})
    assert hi.status_code == 200
    assert hi.json()["cached"] is True
    assert hi.json()["part1"]

    ta = client.post("/sample/translate", json={"language": "ta-IN"})
    assert ta.status_code == 200
    assert ta.json()["language"] == "ta-IN"

    bad = client.post("/sample/translate", json={"language": "xx-YY"})
    assert bad.status_code == 400


def test_story_translate_never_leaks_locked_part2(client):
    fam = client.post(
        "/families",
        json={"family_name": "TranslateFam", "member_name": "Riya", "relation": "Host", "language": "hi-IN"},
    ).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}
    fid = fam["family"]["id"]
    mid = fam["member"]["id"]

    photo_id = new_id()
    story_id = new_id()
    get_db().execute(
        "insert into photos (id, family_id, path, created_at) values (?, ?, ?, ?)",
        (photo_id, fid, f"{fid}/p.jpg", utcnow()),
    )
    get_db().execute(
        """
        insert into stories (
          id, family_id, photo_id, asker_id, teller_id, question, status,
          transcript_part1, transcript_part2, pipeline_json, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            story_id,
            fid,
            photo_id,
            mid,
            mid,
            "What happened?",
            "ADHOORI",
            "Part one text here.",
            "TOP SECRET ENDING",
            "{}",
            utcnow(),
        ),
    )

    res = client.post(f"/stories/{story_id}/translate", headers=headers, json={"language": "en-IN"})
    assert res.status_code == 200
    data = res.json()
    assert data["part1"]
    assert data["part2"] is None
    assert "TOP SECRET ENDING" not in str(data)
