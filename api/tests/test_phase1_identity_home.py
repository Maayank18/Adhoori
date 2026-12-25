from datetime import datetime, timedelta, timezone

from app.db import get_db
from app.security import hash_token


def test_family_creation_issues_member_session_and_supports_legacy_token(client):
    res = client.post(
        "/families",
        json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"},
    )
    assert res.status_code == 200
    body = res.json()
    token = body["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Session appears in /auth/sessions.
    sess = client.get("/auth/sessions", headers=headers)
    assert sess.status_code == 200
    assert len(sess.json()["sessions"]) == 1
    assert sess.json()["current_session_id"] is not None

    # /home responds cleanly for founder.
    home = client.get("/home", headers=headers)
    assert home.status_code == 200
    assert home.json()["me"]["name"] == "Riya"
    assert home.json()["family"]["name"] == "Sharma"

    # Legacy fallback works even if member_session is removed.
    sid = sess.json()["current_session_id"]
    get_db().execute("delete from member_sessions where id = ?", (sid,))
    assert client.get("/home", headers=headers).status_code == 200


def test_second_device_pairing_and_revocation(client):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    h1 = {"Authorization": f"Bearer {fam['access_token']}"}

    pair = client.post("/auth/pair-code", headers=h1)
    assert pair.status_code == 200
    code = pair.json()["code"]
    assert len(code) == 6

    # Redeem on second device.
    redeemed = client.post("/auth/pair", json={"code": code, "device_label": "Laptop"})
    assert redeemed.status_code == 200
    tok2 = redeemed.json()["access_token"]
    sess2_id = redeemed.json()["session_id"]
    h2 = {"Authorization": f"Bearer {tok2}"}
    assert client.get("/home", headers=h2).status_code == 200

    # Code cannot be reused.
    assert client.post("/auth/pair", json={"code": code, "device_label": "Third"}).status_code == 400

    # Revoking device 2 blocks its token immediately.
    assert client.delete(f"/auth/sessions/{sess2_id}", headers=h1).status_code == 200
    assert client.get("/home", headers=h2).status_code == 401

    # Expired code rejected.
    expired = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
    get_db().execute(
        "insert into device_pairings (id, member_id, code_hash, expires_at, created_at) values (?, ?, ?, ?, ?)",
        ("exp-1", fam["member"]["id"], hash_token("999111"), expired, expired),
    )
    assert client.post("/auth/pair", json={"code": "999111"}).status_code == 400


def test_invite_flow_gives_own_identity_and_notifies_inviter(client):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    h1 = {"Authorization": f"Bearer {fam['access_token']}"}

    inv = client.post("/invites", headers=h1, json={"circle": "friends", "relation_label": "College friend"})
    assert inv.status_code == 200
    token = inv.json()["token"]

    # Public preview exposes minimal safe fields only.
    preview = client.get(f"/invites/{token}")
    assert preview.status_code == 200
    assert preview.json()["inviter_name"] == "Riya"
    assert preview.json()["circle"] == "friends"
    assert "members" not in preview.json()

    # Accept creates a separate member identity and session.
    acc = client.post(f"/invites/{token}/accept", json={"name": "Ananya", "language": "en-IN"})
    assert acc.status_code == 200
    ananya_tok = acc.json()["access_token"]
    ananya_id = acc.json()["member"]["id"]
    assert ananya_id != fam["member"]["id"]

    # Cannot reuse invite.
    assert client.post(f"/invites/{token}/accept", json={"name": "Other", "language": "en-IN"}).status_code == 410

    # Inviter receives an unread notification.
    home = client.get("/home", headers=h1).json()
    assert home["unread_notifications"] == 1

    # Invited friend sees their own /home.
    home2 = client.get("/home", headers={"Authorization": f"Bearer {ananya_tok}"}).json()
    assert home2["me"]["name"] == "Ananya"
