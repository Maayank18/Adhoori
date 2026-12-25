from __future__ import annotations

import io
import wave


def _wav_bytes(seconds: float = 0.6, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"\x10\x00" * int(rate * seconds))
    return buf.getvalue()


def _create_family_and_members(client):
    fam = client.post(
        "/families",
        json={"family_name": "Test Parivar", "member_name": "Riya", "language": "hi-IN"},
    ).json()
    token_a = fam["access_token"]
    member_a = fam["member"]["id"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Invite Nani (Tamil)
    inv_b = client.post("/invites", headers=headers_a, json={"circle": "family", "relation_label": "Nani"}).json()
    join_b = client.post(
        f"/invites/{inv_b['token']}/accept",
        json={"name": "Nani", "language": "ta-IN", "relation": "grandmother"},
    ).json()
    token_b = join_b["access_token"]
    member_b = join_b["member"]["id"]
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # Invite Chacha (Hindi, third member for privacy check)
    inv_c = client.post("/invites", headers=headers_a, json={"circle": "family", "relation_label": "Chacha"}).json()
    join_c = client.post(
        f"/invites/{inv_c['token']}/accept",
        json={"name": "Chacha", "language": "hi-IN", "relation": "uncle"},
    ).json()
    headers_c = {"Authorization": f"Bearer {join_c['access_token']}"}

    return member_a, headers_a, member_b, headers_b, headers_c


def test_room_voice_note_and_same_language_skips_ai(client, monkeypatch):
    from app.services import sarvam

    called = {"stt": 0, "tr": 0, "clone": 0}
    monkeypatch.setattr(sarvam, "transcribe_wav", lambda *a, **k: (called.__setitem__("stt", called["stt"] + 1) or {"transcript": "hi"}))
    monkeypatch.setattr(sarvam, "translate_text", lambda *a, **k: (called.__setitem__("tr", called["tr"] + 1) or "hi"))
    monkeypatch.setattr(sarvam, "clone_speech", lambda *a, **k: (called.__setitem__("clone", called["clone"] + 1)))

    member_a, headers_a, member_b, _headers_b, headers_c = _create_family_and_members(client)

    # Upload a voice note in Riya -> Nani room (Hindi)
    res = client.post(
        f"/aangan/rooms/{member_b}/replies",
        headers=headers_a,
        data={"kind": "voice"},
        files={"file": ("note.wav", _wav_bytes(), "audio/wav")},
    )
    assert res.status_code == 200, res.text
    reply_id = res.json()["id"]
    assert isinstance(res.json()["peaks"], list)
    assert called == {"stt": 0, "tr": 0, "clone": 0}

    # Same-language translate (Hindi -> Hindi) costs ZERO AI calls
    tr = client.post(f"/replies/{reply_id}/translate", headers=headers_a, json={"language": "hi-IN"})
    assert tr.status_code == 200
    assert tr.json()["skipped"] is True
    assert tr.json()["reason"] == "same_language"
    assert called == {"stt": 0, "tr": 0, "clone": 0}

    # Third member Chacha cannot translate a private room note between Riya and Nani
    denied = client.post(f"/replies/{reply_id}/translate", headers=headers_c, json={"language": "ta-IN"})
    assert denied.status_code == 403

    # Also Chacha sees empty room with Riya, while Nani sees Riya's note
    assert client.get(f"/aangan/rooms/{member_a}/replies", headers=headers_c).json()["replies"] == []
    nani_list = client.get(f"/aangan/rooms/{member_a}/replies", headers=_headers_b).json()["replies"]
    assert len(nani_list) == 1
    assert nani_list[0]["same_language"] is False
    assert nani_list[0]["can_translate_in_voice"] is False


def test_cross_language_translation_caches_and_requires_consent(client, monkeypatch):
    from app.db import get_db, new_id, utcnow
    from app.services import sarvam

    called = {"stt": 0, "tr": 0, "clone": 0}

    def fake_stt(*_a, **_k):
        called["stt"] += 1
        return {"transcript": "மல்லிகை பூ மணம் இருந்தது"}

    def fake_tr(*_a, **_k):
        called["tr"] += 1
        return "चमेली के फूलों की खुशबू थी।"

    def fake_clone(_voice_id, _text, _lang, dest, **_k):
        called["clone"] += 1
        dest.write_bytes(_wav_bytes(0.4))
        return dest

    monkeypatch.setattr(sarvam, "transcribe_wav", fake_stt)
    monkeypatch.setattr(sarvam, "translate_text", fake_tr)
    monkeypatch.setattr(sarvam, "clone_speech", fake_clone)

    member_a, headers_a, member_b, headers_b, _headers_c = _create_family_and_members(client)

    # Nani sends a Tamil voice note without consent yet
    res = client.post(
        f"/aangan/rooms/{member_a}/replies",
        headers=headers_b,
        data={"kind": "voice"},
        files={"file": ("nani.wav", _wav_bytes(), "audio/wav")},
    )
    assert res.status_code == 200
    rid = res.json()["id"]

    # First translate without consent -> text translated, NO voice clone
    tr1 = client.post(f"/replies/{rid}/translate", headers=headers_a, json={"mode": "voice"})
    assert tr1.status_code == 200
    body1 = tr1.json()
    assert body1["cloned"] is False
    assert body1["audio_url"] is None
    assert body1["note"]
    assert called == {"stt": 1, "tr": 1, "clone": 0}

    # Second call hits cache -> ZERO additional API calls
    tr2 = client.post(f"/replies/{rid}/translate", headers=headers_a, json={"mode": "voice"})
    assert tr2.status_code == 200
    assert tr2.json()["cached"] is True
    assert called == {"stt": 1, "tr": 1, "clone": 0}

    # Now grant consent + saved voice_id for Nani and send a new note
    db = get_db()
    db.execute("update members set voice_id = ? where id = ?", ("svc-nani-voice", member_b))
    db.execute(
        "insert into consents (id, member_id, story_id, granted, audio_path, created_at) values (?, ?, ?, ?, ?, ?)",
        (new_id(), member_b, "story-consent", 1, "fam/consent.webm", utcnow()),
    )

    res2 = client.post(
        f"/aangan/rooms/{member_a}/replies",
        headers=headers_b,
        data={"kind": "voice"},
        files={"file": ("nani2.wav", _wav_bytes(), "audio/wav")},
    )
    rid2 = res2.json()["id"]

    tr3 = client.post(f"/replies/{rid2}/translate", headers=headers_a, json={"mode": "voice"})
    assert tr3.status_code == 200
    body3 = tr3.json()
    assert body3["cloned"] is True
    assert body3["audio_url"]
    assert called == {"stt": 2, "tr": 2, "clone": 1}

    # Re-reading room list returns cached translation with NO extra API calls
    listed = client.get(f"/aangan/rooms/{member_b}/replies", headers=headers_a).json()["replies"]
    hit = next(r for r in listed if r["id"] == rid2)
    assert hit["translated"]["cloned"] is True
    assert hit["translated"]["audio_url"]
    assert called == {"stt": 2, "tr": 2, "clone": 1}
