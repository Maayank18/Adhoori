from __future__ import annotations

import json

from app.services.audio import write_tone_wav


def _png() -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_two_way_live_room_speaking_photos_reactions_and_inline_translation(client, tmp_path):
    # 1. Host (Maya) creates Aangan; Ravi & Kabir join via Aangan join code.
    maya = client.post(
        "/families",
        json={"family_name": "Garg", "member_name": "Maya", "relation": "Host", "language": "hi-IN"},
    ).json()
    h_maya = {"Authorization": f"Bearer {maya['access_token']}"}
    maya_id = maya["member"]["id"]

    join_code = client.get("/families/join-code", headers=h_maya).json()["code"]
    ravi = client.post(
        "/families/join",
        json={"code": join_code, "member_name": "Ravi", "relation": "Brother", "language": "en-IN", "circle": "family"},
    ).json()
    h_ravi = {"Authorization": f"Bearer {ravi['access_token']}"}
    ravi_id = ravi["member"]["id"]

    kabir = client.post(
        "/families/join",
        json={"code": join_code, "member_name": "Kabir", "relation": "Friend", "language": "ta-IN", "circle": "friends"},
    ).json()
    h_kabir = {"Authorization": f"Bearer {kabir['access_token']}"}

    wav = tmp_path / "voice.wav"
    write_tone_wav(wav, seconds=2.5, freq=260)

    # 2. Maya sends a speaking photo scoped privately to Ravi's chat room.
    mem_res = client.post(
        "/memories",
        headers=h_maya,
        data={
            "title": "Chai on the terrace",
            "kind": "open",
            "visibility": "selected",
            "member_ids": json.dumps([ravi_id]),
        },
        files={
            "photo": ("chai.png", _png(), "image/png"),
            "audio": ("voice.wav", wav.read_bytes(), "audio/wav"),
        },
    )
    assert mem_res.status_code == 200
    mem_id = mem_res.json()["id"]

    # 3. Maya sends a 📸 reaction (previously crashed with 400!) and a voice note in Ravi's room.
    rx_res = client.post(
        f"/aangan/rooms/{ravi_id}/replies",
        headers=h_maya,
        data={"kind": "reaction", "reaction": "📸"},
    )
    assert rx_res.status_code == 200

    v_res = client.post(
        f"/aangan/rooms/{ravi_id}/replies",
        headers=h_maya,
        data={"kind": "voice"},
        files={"file": ("note.wav", wav.read_bytes(), "audio/wav")},
    )
    assert v_res.status_code == 200
    reply_id = v_res.json()["id"]

    # 4. Both Maya and Ravi see the speaking photo WITH audio_url, peaks, language, and replies!
    ravi_room = client.get(f"/aangan/rooms/{maya_id}", headers=h_ravi).json()
    assert len(ravi_room["memories"]) == 1
    rm = ravi_room["memories"][0]
    assert rm["id"] == mem_id
    assert rm["audio_url"]
    assert rm["language"] == "hi-IN"
    assert len(rm["peaks"]) > 0

    maya_room = client.get(f"/aangan/rooms/{ravi_id}", headers=h_maya).json()
    assert [m["id"] for m in maya_room["memories"]] == [mem_id]

    ravi_replies = client.get(f"/aangan/rooms/{maya_id}/replies", headers=h_ravi).json()["replies"]
    assert len(ravi_replies) == 2
    assert any(r["reaction"] == "📸" for r in ravi_replies)

    # 5. Third member (Kabir) cannot see Maya <-> Ravi's private speaking photo.
    kabir_room = client.get(f"/aangan/rooms/{maya_id}", headers=h_kabir).json()
    assert kabir_room["memories"] == []

    # 6. Inline language switching on both speaking photo and voice reply works & caches.
    tr_mem = client.post(
        f"/memories/{mem_id}/translate",
        headers=h_ravi,
        json={"language": "en-IN", "mode": "text"},
    )
    assert tr_mem.status_code == 200
    assert tr_mem.json()["language"] == "en-IN"

    tr_reply = client.post(
        f"/replies/{reply_id}/translate",
        headers=h_ravi,
        json={"language": "en-IN", "mode": "text"},
    )
    assert tr_reply.status_code == 200
    assert tr_reply.json()["language"] == "en-IN"

    # Cached translation shows up immediately inside room memories payload.
    refreshed_room = client.get(f"/aangan/rooms/{maya_id}", headers=h_ravi).json()
    assert len(refreshed_room["memories"][0]["translations"]) == 1
