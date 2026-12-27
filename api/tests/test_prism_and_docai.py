from __future__ import annotations

import io
import wave


def _png_bytes() -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def _wav_bytes(seconds: float = 0.5, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"\x10\x00" * int(rate * seconds))
    return buf.getvalue()


def test_prism_story_safety_and_spoken_consent(client, monkeypatch):
    from app.services import sarvam

    # 1) Spoken consent check catches accidental "Yes" tap when audio says "nahi"
    monkeypatch.setattr(
        sarvam,
        "transcribe_wav",
        lambda *_a, **_k: {"transcript": "nahi, mat karo", "language_code": "hi-IN", "words": []},
    )
    fam = client.post("/families", json={"family_name": "Verma", "member_name": "Riya", "language": "hi-IN"}).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}
    photo = client.post("/photos", headers=headers, files={"file": ("p.png", _png_bytes(), "image/png")}).json()
    tag = client.post(
        f"/photos/{photo['id']}/tags",
        headers=headers,
        json={"name": "Nani", "relation": "grandmother", "language": "hi-IN", "x": 0.5, "y": 0.5},
    ).json()
    story = client.post(
        "/stories",
        headers=headers,
        json={"photo_id": photo["id"], "teller_id": tag["member"]["id"], "question": "Tell me about that day"},
    ).json()
    ask_token = story["elder_link"].rstrip("/").split("/")[-1]

    consent_res = client.post(
        f"/ask/{ask_token}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", _wav_bytes(), "audio/wav")},
    )
    assert consent_res.status_code == 200, consent_res.text
    assert consent_res.json()["granted"] is False
    assert consent_res.json()["consent_check"]["decision"] == "refused"

    # 2) Prism grief/safety rule disables cliffhanger cleanly
    res = sarvam.evaluate_story_safety("She was in the hospital and passed away peacefully.")
    assert res["sensitive"] is True
    assert res["tone"] == "sensitive"


def test_heirloom_doc_ai_scan_tracker_translate_read_aloud_and_delete(client, monkeypatch):
    from app.services import sarvam

    calls = {"tr": 0, "tts": 0}

    def fake_tr(text, source, target, **_k):
        calls["tr"] += 1
        return f"[{target}] {text}"

    def fake_tts(_text, _lang, dest, **_k):
        calls["tts"] += 1
        dest.write_bytes(_wav_bytes(0.4))
        return dest

    monkeypatch.setattr(sarvam, "translate_text", fake_tr)
    monkeypatch.setattr(sarvam, "speak_narration", fake_tts)

    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Mayank", "language": "en-IN"}).json()
    h_owner = {"Authorization": f"Bearer {fam['access_token']}"}
    other = client.post(
        "/families/join",
        json={"code": fam["join_code"], "member_name": "Priya", "language": "hi-IN", "circle": "family"},
    ).json()
    h_other = {"Authorization": f"Bearer {other['access_token']}"}

    # Upload wedding card scan (mock Doc AI + Prism run in background task synchronously in TestClient)
    created = client.post(
        "/heirlooms",
        headers=h_owner,
        data={"title": "1978 Wedding Card", "doc_kind": "wedding_card", "source_language": "hi-IN", "year_label": "1978"},
        files={"photo": ("card.png", _png_bytes(), "image/png")},
    )
    assert created.status_code == 200, created.text
    hid = created.json()["id"]

    # List & verify tracker stats
    listed = client.get("/heirlooms", headers=h_owner).json()
    assert listed["stats"]["total"] == 1
    assert listed["stats"]["wedding_cards"] == 1
    assert listed["stats"]["ready"] == 1
    item = listed["heirlooms"][0]
    assert item["status"] == "READY"
    assert item["extracted_text"]
    assert item["prism"]["tone"] == "celebratory"

    # Translate caches on second call
    tr1 = client.post(f"/heirlooms/{hid}/translate", headers=h_owner, json={"language": "en-IN"})
    assert tr1.status_code == 200 and tr1.json()["cached"] is False
    tr2 = client.post(f"/heirlooms/{hid}/translate", headers=h_owner, json={"language": "en-IN"})
    assert tr2.status_code == 200 and tr2.json()["cached"] is True
    assert calls["tr"] == 1

    # Read aloud caches Bulbul WAV on second call
    ra1 = client.post(f"/heirlooms/{hid}/read-aloud", headers=h_owner, json={"language": "en-IN"})
    assert ra1.status_code == 200 and ra1.json()["cached"] is False
    assert ra1.json()["audio_url"]
    ra2 = client.post(f"/heirlooms/{hid}/read-aloud", headers=h_owner, json={"language": "en-IN"})
    assert ra2.status_code == 200 and ra2.json()["cached"] is True
    assert calls["tts"] == 1

    # Non-author cannot delete
    assert client.delete(f"/heirlooms/{hid}", headers=h_other).status_code == 403
    # Author deletes cleanly
    assert client.delete(f"/heirlooms/{hid}", headers=h_owner).status_code == 200
    assert client.get("/heirlooms", headers=h_owner).json()["stats"]["total"] == 0

    # Health exposes new spend counters without leaking secrets
    health = client.get("/health").json()
    assert "prism_calls" in health["usage_today"]
    assert "doc_ai_scans" in health["usage_today"]
