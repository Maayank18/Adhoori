from __future__ import annotations


def test_family_join_code_create_join_notify_and_rotate(client):
    fam = client.post(
        "/families",
        json={"family_name": "Garg Parivar", "member_name": "Mayank", "language": "hi-IN"},
    )
    assert fam.status_code == 200, fam.text
    f_body = fam.json()
    join_code = f_body["join_code"]
    assert len(join_code) == 7 and join_code[3] == "-"
    token_owner = f_body["access_token"]
    owner_id = f_body["member"]["id"]
    headers_owner = {"Authorization": f"Bearer {token_owner}"}

    # GET /families/join-code returns matching code + WhatsApp URL
    info = client.get("/families/join-code", headers=headers_owner)
    assert info.status_code == 200
    assert info.json()["formatted_code"] == join_code
    assert "wa.me" in info.json()["whatsapp_url"]

    # Another family member joins using lowercase without hyphen
    messy_code = join_code.replace("-", " ").lower()
    joined = client.post(
        "/families/join",
        json={
            "code": messy_code,
            "member_name": "Nani",
            "relation": "Grandmother",
            "circle": "family",
            "language": "ta-IN",
        },
    )
    assert joined.status_code == 200, joined.text
    j_body = joined.json()
    assert j_body["family"]["id"] == f_body["family"]["id"]
    assert j_body["member"]["id"] != owner_id
    assert j_body["access_token"] != token_owner

    # Nani immediately appears as a doorway in Mayank's Aangan mesh
    mesh = client.get("/aangan/mesh", headers=headers_owner)
    assert mesh.status_code == 200
    names = [n["name"] for n in mesh.json()["nodes"]]
    assert "Nani" in names

    # Mayank got notified
    notifs = client.get("/notifications", headers=headers_owner).json()["notifications"]
    assert any(n["kind"] == "member_joined" and "Nani" in n["title"] for n in notifs)

    # Rotate code -> old code immediately fails with 404
    rot = client.post("/families/join-code/rotate", headers=headers_owner)
    assert rot.status_code == 200
    new_code = rot.json()["formatted_code"]
    assert new_code != join_code

    old_attempt = client.post(
        "/families/join",
        json={"code": join_code, "member_name": "Stranger", "language": "en-IN"},
    )
    assert old_attempt.status_code == 404

    # New code works for a friend
    friend = client.post(
        "/families/join",
        json={"code": new_code, "member_name": "Rohan", "circle": "friends", "language": "en-IN"},
    )
    assert friend.status_code == 200
    assert friend.json()["member"]["name"] == "Rohan"


def test_family_join_code_rejects_short_code(client):
    res = client.post(
        "/families/join",
        json={"code": "12", "member_name": "Test", "language": "hi-IN"},
    )
    assert res.status_code in {400, 422}
