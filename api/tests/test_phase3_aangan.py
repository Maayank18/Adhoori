from app.services.audio import write_tone_wav


def _png():
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_mesh_glow_relationship_and_room_permissions(client, tmp_path):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    h_riya = {"Authorization": f"Bearer {fam['access_token']}"}
    inv = client.post("/invites", headers=h_riya, json={"circle": "friends", "relation_label": "College friend"}).json()
    acc = client.post(f"/invites/{inv['token']}/accept", json={"name": "Kabir", "language": "en-IN"}).json()
    h_kabir = {"Authorization": f"Bearer {acc['access_token']}"}
    kabir_id = acc["member"]["id"]

    wav = tmp_path / "m.wav"
    write_tone_wav(wav, seconds=3, freq=220)
    # Kabir posts one PRIVATE and one ALL memory.
    client.post(
        "/memories",
        headers=h_kabir,
        data={"title": "Private thought", "kind": "open", "visibility": "private"},
        files={"photo": ("p.png", _png(), "image/png"), "audio": ("m.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(
        "/memories",
        headers=h_kabir,
        data={"title": "Public chai", "kind": "open", "visibility": "all"},
        files={"photo": ("p.png", _png(), "image/png"), "audio": ("m.wav", wav.read_bytes(), "audio/wav")},
    )

    mesh = client.get("/aangan/mesh", headers=h_riya).json()
    assert len(mesh["nodes"]) == 1
    node = mesh["nodes"][0]
    assert node["name"] == "Kabir"
    assert node["circle"] == "friends"
    assert node["glow"] is True
    assert node["unheard_memories"] == 1  # private memory NOT counted or leaked!

    # Move Kabir to 'others' circle.
    upd = client.put(
        f"/aangan/relationships/{kabir_id}",
        headers=h_riya,
        json={"circle": "others", "relation_label": "Neighbour"},
    )
    assert upd.status_code == 200
    assert client.get("/aangan/mesh", headers=h_riya).json()["nodes"][0]["circle"] == "others"

    # Room only returns visible memory, never private one.
    room = client.get(f"/aangan/rooms/{kabir_id}", headers=h_riya).json()
    titles = [m["title"] for m in room["memories"]]
    assert titles == ["Public chai"]


def test_mesh_scales_cleanly_with_50_members(client):
    fam = client.post("/families", json={"family_name": "Big", "member_name": "Me", "language": "hi-IN"}).json()
    h = {"Authorization": f"Bearer {fam['access_token']}"}
    from app.db import get_db, new_id, utcnow

    for i in range(50):
        get_db().execute(
            "insert into members (id, family_id, name, relation, language, created_at) values (?, ?, ?, ?, ?, ?)",
            (new_id(), fam["family"]["id"], f"Member {i}", "friend" if i % 2 else "cousin", "hi-IN", utcnow()),
        )
    mesh = client.get("/aangan/mesh", headers=h).json()
    assert len(mesh["nodes"]) == 50
