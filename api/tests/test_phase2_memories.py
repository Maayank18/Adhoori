from app.services.audio import write_tone_wav


def _create_family_and_friend(client):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    h_riya = {"Authorization": f"Bearer {fam['access_token']}"}
    inv = client.post("/invites", headers=h_riya, json={"circle": "friends", "relation_label": "Friend"}).json()
    acc = client.post(f"/invites/{inv['token']}/accept", json={"name": "Ananya", "language": "en-IN"}).json()
    h_ananya = {"Authorization": f"Bearer {acc['access_token']}"}
    return h_riya, fam["member"]["id"], h_ananya, acc["member"]["id"]


def _png():
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_private_memory_blocked_for_other_member(client, tmp_path):
    h_riya, _, h_ananya, _ = _create_family_and_friend(client)
    wav = tmp_path / "m.wav"
    write_tone_wav(wav, seconds=3, freq=220)

    created = client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Secret note", "kind": "open"},  # default visibility=private
        files={
            "photo": ("p.png", _png(), "image/png"),
            "audio": ("m.wav", wav.read_bytes(), "audio/wav"),
        },
    )
    assert created.status_code == 200, created.text
    mid = created.json()["id"]
    assert created.json()["visibility"] == "private"

    # Author can read.
    assert client.get(f"/memories/{mid}", headers=h_riya).status_code == 200
    # Friend MUST get 403.
    assert client.get(f"/memories/{mid}", headers=h_ananya).status_code == 403


def test_circle_memory_replies_notifications_and_delete(client, tmp_path):
    h_riya, _, h_ananya, _ = _create_family_and_friend(client)
    wav = tmp_path / "m.wav"
    write_tone_wav(wav, seconds=3, freq=240)

    created = client.post(
        "/memories",
        headers=h_riya,
        data={
            "title": "College reunion",
            "kind": "open",
            "visibility": "circle",
            "circles": '["friends"]',
        },
        files={
            "photo": ("p.png", _png(), "image/png"),
            "audio": ("m.wav", wav.read_bytes(), "audio/wav"),
        },
    )
    assert created.status_code == 200, created.text
    mid = created.json()["id"]

    # Friend can view and gets notified.
    detail = client.get(f"/memories/{mid}", headers=h_ananya)
    assert detail.status_code == 200
    assert detail.json()["heard"] is False
    assert client.post(f"/memories/{mid}/heard", headers=h_ananya).status_code == 200
    assert client.get(f"/memories/{mid}", headers=h_ananya).json()["heard"] is True

    # Friend sends reaction, text, and voice reply.
    assert client.post(f"/memories/{mid}/replies", headers=h_ananya, data={"kind": "reaction", "reaction": "♥"}).status_code == 200
    assert client.post(f"/memories/{mid}/replies", headers=h_ananya, data={"kind": "text", "text_content": "Miss this!"}).status_code == 200
    assert (
        client.post(
            f"/memories/{mid}/replies",
            headers=h_ananya,
            data={"kind": "voice"},
            files={"file": ("r.wav", wav.read_bytes(), "audio/wav")},
        ).status_code
        == 200
    )

    replies = client.get(f"/memories/{mid}/replies", headers=h_riya).json()["replies"]
    assert len(replies) == 3

    # Notifications work & mark-all-read clears unread count.
    notifs = client.get("/notifications", headers=h_riya).json()
    assert notifs["unread"] >= 3
    assert client.post("/notifications/read-all", headers=h_riya).status_code == 200
    assert client.get("/notifications", headers=h_riya).json()["unread"] == 0

    # Non-author cannot delete; author can.
    assert client.delete(f"/memories/{mid}", headers=h_ananya).status_code == 403
    assert client.delete(f"/memories/{mid}", headers=h_riya).status_code == 200
    assert client.get(f"/memories/{mid}", headers=h_riya).status_code == 404
