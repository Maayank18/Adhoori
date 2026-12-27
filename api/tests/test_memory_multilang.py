from __future__ import annotations

import io
import wave


def _wav_bytes(seconds: float = 0.7, rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(b"\x10\x00" * int(rate * seconds))
    return buf.getvalue()


def _png_bytes() -> bytes:
    # Minimal valid 1x1 PNG
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_memory_multilingual_cache_and_consent(client, monkeypatch):
    from app.services import audio as audio_svc
    from app.services import sarvam

    called = {"stt": 0, "tr": 0, "create_voice": 0, "clone": 0}

    def fake_stt(*_a, **_k):
        called["stt"] += 1
        return {"transcript": "आज सुबह छत पर चाय पी।"}

    def fake_tr(text, source, target, **_k):
        called["tr"] += 1
        return f"[{target}] {text}"

    def fake_best_clip(_src, dest, **_k):
        dest.write_bytes(_wav_bytes(0.5))
        return dest

    def fake_create_voice(*_a, **_k):
        called["create_voice"] += 1
        return "svc-mem-voice"

    def fake_clone(_vid, _text, _lang, dest, **_k):
        called["clone"] += 1
        dest.write_bytes(_wav_bytes(0.5))
        return dest

    monkeypatch.setattr(sarvam, "transcribe_wav", fake_stt)
    monkeypatch.setattr(sarvam, "translate_text", fake_tr)
    monkeypatch.setattr(sarvam, "create_voice", fake_create_voice)
    monkeypatch.setattr(sarvam, "clone_speech", fake_clone)
    monkeypatch.setattr(audio_svc, "select_best_clone_clip", fake_best_clip)

    # Setup family with Riya (hi-IN) and Nani (ta-IN) via join code
    fam = client.post(
        "/families",
        json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"},
    ).json()
    h_riya = {"Authorization": f"Bearer {fam['access_token']}"}
    nani = client.post(
        "/families/join",
        json={"code": fam["join_code"], "member_name": "Nani", "language": "ta-IN", "circle": "family"},
    ).json()
    h_nani = {"Authorization": f"Bearer {nani['access_token']}"}

    # 1) Memory WITHOUT consent shared to all
    m1 = client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Terrace chai", "kind": "open", "visibility": "all", "consent_granted": "false"},
        files={
            "photo": ("p.png", _png_bytes(), "image/png"),
            "audio": ("m.wav", _wav_bytes(), "audio/wav"),
        },
    ).json()
    mid1 = m1["id"]

    # Same language skips all AI
    same = client.post(f"/memories/{mid1}/translate", headers=h_riya, json={"language": "hi-IN"})
    assert same.status_code == 200 and same.json()["skipped"] is True
    assert called == {"stt": 0, "tr": 0, "create_voice": 0, "clone": 0}

    # Tamil without consent -> STT + translate only, NO voice cloning
    tr_ta = client.post(f"/memories/{mid1}/translate", headers=h_nani, json={"language": "ta-IN"})
    assert tr_ta.status_code == 200
    assert tr_ta.json()["cloned"] is False
    assert tr_ta.json()["audio_url"] is None
    assert called == {"stt": 1, "tr": 1, "create_voice": 0, "clone": 0}

    # Second language (English) REUSES cached transcript (skips STT!)
    tr_en = client.post(f"/memories/{mid1}/translate", headers=h_nani, json={"language": "en-IN"})
    assert tr_en.status_code == 200
    assert called == {"stt": 1, "tr": 2, "create_voice": 0, "clone": 0}

    # Re-requesting Tamil hits cache (0 new calls!)
    tr_ta2 = client.post(f"/memories/{mid1}/translate", headers=h_nani, json={"language": "ta-IN"})
    assert tr_ta2.status_code == 200 and tr_ta2.json()["cached"] is True
    assert called == {"stt": 1, "tr": 2, "create_voice": 0, "clone": 0}

    # 2) Memory WITH recorded consent -> creates voice once, clones once, caches forever!
    m2 = client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Rain song", "kind": "open", "visibility": "all", "consent_granted": "true"},
        files={
            "photo": ("p2.png", _png_bytes(), "image/png"),
            "audio": ("m2.wav", _wav_bytes(), "audio/wav"),
            "consent_file": ("c.wav", _wav_bytes(0.4), "audio/wav"),
        },
    ).json()
    mid2 = m2["id"]
    tr_voice = client.post(f"/memories/{mid2}/translate", headers=h_nani, json={"language": "ta-IN"})
    assert tr_voice.status_code == 200
    assert tr_voice.json()["cloned"] is True
    assert tr_voice.json()["audio_url"]
    assert called == {"stt": 2, "tr": 3, "create_voice": 1, "clone": 1}

    # GET /memories/{id} returns cached translation without new API calls
    detail = client.get(f"/memories/{mid2}", headers=h_nani).json()
    assert len(detail["translations"]) == 1
    assert detail["translations"][0]["language"] == "ta-IN"
    assert detail["translations"][0]["cloned"] is True
    assert called == {"stt": 2, "tr": 3, "create_voice": 1, "clone": 1}

    # 3) Private memory cannot be translated by another member
    priv = client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Secret", "kind": "open", "visibility": "private"},
        files={
            "photo": ("p3.png", _png_bytes(), "image/png"),
            "audio": ("m3.wav", _wav_bytes(), "audio/wav"),
        },
    ).json()
    denied = client.post(f"/memories/{priv['id']}/translate", headers=h_nani, json={"language": "ta-IN"})
    assert denied.status_code == 403
