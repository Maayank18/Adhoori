from app.services.audio import write_tone_wav


def _png():
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_share_link_is_isolated_revocable_and_never_leaks_locked_part2(client, tmp_path):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    h = {"Authorization": f"Bearer {fam['access_token']}"}
    wav = tmp_path / "m.wav"
    write_tone_wav(wav, seconds=12, freq=220)

    # Create an ADHOORI speaking photo + another private photo.
    adhoori = client.post(
        "/memories",
        headers=h,
        data={"title": "Secret ending", "kind": "adhoori", "visibility": "private"},
        files={"photo": ("p.png", _png(), "image/png"), "audio": ("m.wav", wav.read_bytes(), "audio/wav")},
    ).json()
    client.post(
        "/memories",
        headers=h,
        data={"title": "Never leak this", "kind": "open", "visibility": "private"},
        files={"photo": ("p.png", _png(), "image/png"), "audio": ("m.wav", wav.read_bytes(), "audio/wav")},
    )

    share = client.post(f"/memories/{adhoori['id']}/shares", headers=h).json()
    tok = share["token"]
    share_id = share["id"]

    # Public share view strictly exposes ONLY that single memory, locked, no tree or other memories.
    view = client.get(f"/share/{tok}")
    assert view.status_code == 200
    body = view.json()
    assert body["title"] == "Secret ending"
    assert body["is_locked"] is True
    assert "part2" not in str(body).lower()
    assert "never leak" not in str(body).lower()
    assert "members" not in body
    assert "family_name" not in body
    assert "replies" not in body

    # Revoking kills the link immediately.
    assert client.delete(f"/shares/{share_id}", headers=h).status_code == 200
    assert client.get(f"/share/{tok}").status_code == 404


def test_universe_filters_private_memories_per_viewer(client, tmp_path):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    h_riya = {"Authorization": f"Bearer {fam['access_token']}"}
    inv = client.post("/invites", headers=h_riya, json={"circle": "friends", "relation_label": "Friend"}).json()
    acc = client.post(f"/invites/{inv['token']}/accept", json={"name": "Tara", "language": "en-IN"}).json()
    h_tara = {"Authorization": f"Bearer {acc['access_token']}"}

    wav = tmp_path / "m.wav"
    write_tone_wav(wav, seconds=3, freq=220)
    client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Riya private", "kind": "open", "visibility": "private"},
        files={"photo": ("p.png", _png(), "image/png"), "audio": ("m.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Riya shared", "kind": "open", "visibility": "all"},
        files={"photo": ("p.png", _png(), "image/png"), "audio": ("m.wav", wav.read_bytes(), "audio/wav")},
    )

    u_tara = client.get("/universe", headers=h_tara).json()
    titles = [m["title"] for p in u_tara["people"] for m in p["memories"]]
    assert titles == ["Riya shared"]
