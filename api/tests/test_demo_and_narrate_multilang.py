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
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_demo_translate_speak_and_cache(client):
    bad = client.post("/demo/translate-speak", json={"text": "Hi", "target_language": "xx-YY"})
    assert bad.status_code == 400

    empty = client.post("/demo/translate-speak", json={"text": "   ", "target_language": "ml-IN"})
    assert empty.status_code == 400

    first = client.post(
        "/demo/translate-speak",
        json={"text": "आज बारिश बहुत तेज़ है।", "source_language": "hi-IN", "target_language": "ml-IN", "want_audio": True},
    )
    assert first.status_code == 200
    d1 = first.json()
    assert d1["language"] == "ml-IN"
    assert d1["cloned"] is False
    assert d1["audio_url"] and d1["audio_url"].startswith("data:audio/wav;base64,")
    assert len(d1["peaks"]) > 0
    assert d1["cached"] is False

    second = client.post(
        "/demo/translate-speak",
        json={"text": "आज बारिश बहुत तेज़ है।", "source_language": "hi-IN", "target_language": "ml-IN", "want_audio": True},
    )
    assert second.status_code == 200
    assert second.json()["cached"] is True


def test_demo_translate_speak_audio_roundtrip(client):
    res = client.post(
        "/demo/translate-speak-audio",
        data={"source_language": "auto", "target_language": "ml-IN"},
        files={"file": ("clip.wav", _wav_bytes(0.9), "audio/wav")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["transcript"]
    assert body["language"] == "ml-IN"
    assert body["cloned"] is False
    assert body["audio_url"] and body["audio_url"].startswith("data:audio/wav;base64,")


def test_memory_narrate_mode_speaks_without_cloning_and_upgrades_text_cache(client):
    fam = client.post(
        "/families",
        json={"family_name": "NarrateFam", "member_name": "Riya", "language": "hi-IN"},
    ).json()
    h_riya = {"Authorization": f"Bearer {fam['access_token']}"}
    nani = client.post(
        "/families/join",
        json={"code": fam["join_code"], "member_name": "Nani", "language": "ml-IN", "circle": "family"},
    ).json()
    h_nani = {"Authorization": f"Bearer {nani['access_token']}"}

    m = client.post(
        "/memories",
        headers=h_riya,
        data={"title": "Rain", "kind": "open", "visibility": "all", "consent_granted": "false"},
        files={
            "photo": ("p.png", _png_bytes(), "image/png"),
            "audio": ("m.wav", _wav_bytes(), "audio/wav"),
        },
    ).json()
    mid = m["id"]

    # Default mode="voice" without consent stays text-only (no cloning!)
    text_only = client.post(f"/memories/{mid}/translate", headers=h_nani, json={"language": "ml-IN", "mode": "voice"})
    assert text_only.status_code == 200
    assert text_only.json()["cloned"] is False
    assert text_only.json()["audio_url"] is None

    # mode="narrate" upgrades cache to neutral Sarvam Bulbul audio WITHOUT cloning speaker's voice!
    narrated = client.post(f"/memories/{mid}/translate", headers=h_nani, json={"language": "ml-IN", "mode": "narrate"})
    assert narrated.status_code == 200
    assert narrated.json()["cloned"] is False
    assert narrated.json()["audio_url"] is not None
