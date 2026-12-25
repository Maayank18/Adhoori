import pytest

from app.config import get_settings
from app.errors import AppError
from app.services.audio import write_tone_wav
from app.services.budget import check_and_record, today_usage


def _setup_story(client):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    photo_id = client.post("/photos", headers=headers, files={"file": ("p.png", png, "image/png")}).json()["id"]
    tag = client.post(
        f"/photos/{photo_id}/tags",
        headers=headers,
        json={"x": 0.4, "y": 0.5, "name": "Nani", "relation": "grandmother", "language": "ta-IN"},
    ).json()
    story = client.post(
        "/stories",
        headers=headers,
        json={"photo_id": photo_id, "teller_id": tag["member"]["id"], "question": "What happened?"},
    ).json()
    return headers, photo_id, tag["member"]["id"], story


def test_budget_enforces_daily_sarvam_and_clone_caps(client, monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setenv("MOCK_CALLS", "false")
    monkeypatch.setenv("MEDIA_SECRET", "strong-test-secret-key-for-budget-tests-123456")
    monkeypatch.setenv("MAX_DAILY_CLONE_CREATIONS", "1")
    monkeypatch.setenv("MAX_DAILY_SARVAM_CALLS", "3")
    monkeypatch.setenv("MAX_DAILY_LIVEKIT_TOKENS", "2")
    get_settings.cache_clear()

    check_and_record("voice_create", units=1, family_id="f1")
    with pytest.raises(AppError) as exc:
        check_and_record("voice_create", units=1, family_id="f1")
    assert exc.value.status_code == 429

    check_and_record("stt", units=10, family_id="f1")
    check_and_record("llm_cut", units=1, family_id="f1")
    with pytest.raises(AppError) as exc2:
        check_and_record("tts", units=20, family_id="f1")
    assert exc2.value.status_code == 429

    check_and_record("livekit_token", units=1)
    check_and_record("livekit_token", units=1)
    with pytest.raises(AppError) as exc3:
        check_and_record("livekit_token", units=1)
    assert exc3.value.status_code == 429

    usage = today_usage()
    assert usage["sarvam_calls"]["used"] == 3
    assert usage["voice_creates"]["used"] == 1
    assert usage["livekit_tokens"]["used"] == 2


def test_consent_prompt_cached_globally_across_stories(client, monkeypatch):
    headers, photo_id, teller_id, story1 = _setup_story(client)
    story2 = client.post(
        "/stories",
        headers=headers,
        json={"photo_id": photo_id, "teller_id": teller_id, "question": "Tell another story?"},
    ).json()

    tts_calls: list[str] = []

    def fake_speak(text, language, dest, family_id=None):
        tts_calls.append(text)
        write_tone_wav(dest, seconds=1.0, freq=220)
        return dest

    monkeypatch.setattr("app.routes.ask.speak_narration", fake_speak)

    r1 = client.get(f"/ask/{story1['elder_token']}")
    r2 = client.get(f"/ask/{story2['elder_token']}")
    assert r1.status_code == 200
    assert r2.status_code == 200
    # Story 1 synthesizes question + consent_prompt (2 calls).
    # Story 2 reuses shared/consent_prompt-ta-IN.wav so only synthesizes question (1 call)!
    assert len(tts_calls) == 3


def test_pipeline_translates_part1_and_part2_only_once(client, tmp_path, monkeypatch):
    _, _, _, story = _setup_story(client)
    translated_inputs: list[str] = []

    def fake_translate(text, source, target, names=None, family_id=None):
        translated_inputs.append(text)
        return f"HI:{text}"

    monkeypatch.setattr("app.services.sarvam.translate_text", fake_translate)
    wav = tmp_path / "a.wav"
    write_tone_wav(wav, seconds=12, freq=180)
    client.post(
        f"/ask/{story['elder_token']}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(f"/ask/{story['elder_token']}/answer", files={"file": ("a.wav", wav.read_bytes(), "audio/wav")})
    # Should translate ONLY part1 and part2 (2 calls), NOT full+part1+part2 (3 calls).
    assert len(translated_inputs) == 2


def test_transcribe_rejects_long_audio_and_cleans_temp_files(client, tmp_path):
    headers, _, _, _ = _setup_story(client)
    long_wav = tmp_path / "long.wav"
    write_tone_wav(long_wav, seconds=40, freq=220)
    res = client.post(
        "/transcribe",
        headers=headers,
        files={"file": ("long.wav", long_wav.read_bytes(), "audio/wav")},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "audio_too_long"

    # Temp files should be cleaned up automatically.
    work_dir = get_settings().data_dir / "work"
    assert not list(work_dir.glob("ask-*.webm"))
    assert not list(work_dir.glob("ask-*.wav"))


def test_health_exposes_safe_usage_today_without_secrets(client):
    body = client.get("/health").json()
    assert "usage_today" in body
    assert "sarvam_calls" in body["usage_today"]
    assert "livekit_tokens" in body["usage_today"]
    assert "sarvam_api_key" not in str(body).lower()
