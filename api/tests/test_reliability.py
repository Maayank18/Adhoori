from datetime import datetime, timedelta, timezone

from app.config import get_settings
from app.db import dumps, get_db, loads
from app.services.audio import write_tone_wav
from app.services.cliffhanger import fallback_cut_ms, words_to_sentences


def _create_story(client):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    token = fam["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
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
    return headers, tag["member"]["id"], story


def test_elder_question_translated_only_once_across_polls(client, monkeypatch):
    _, _, story = _create_story(client)
    calls = 0

    def fake_translate(text, _src, _tgt, family_id=None):
        nonlocal calls
        calls += 1
        return f"TA:{text}"

    monkeypatch.setattr("app.routes.ask.translate_text", fake_translate)
    first = client.get(f"/ask/{story['elder_token']}")
    second = client.get(f"/ask/{story['elder_token']}")
    third = client.get(f"/ask/{story['elder_token']}")
    assert first.status_code == 200
    assert second.status_code == 200
    assert third.status_code == 200
    assert calls == 1
    assert first.json()["question"] == "TA:What happened?"
    assert third.json()["question"] == "TA:What happened?"


def test_stuck_processing_story_can_retry_after_five_minutes(client):
    headers, _, story = _create_story(client)
    story_id = story["id"]
    recent = datetime.now(timezone.utc).isoformat()
    get_db().execute(
        "update stories set status = 'PROCESSING', pipeline_json = ? where id = ?",
        (dumps({"processing_started_at": recent}), story_id),
    )
    assert client.post(f"/stories/{story_id}/retry", headers=headers).status_code == 409

    old = (datetime.now(timezone.utc) - timedelta(minutes=6)).isoformat()
    get_db().execute(
        "update stories set pipeline_json = ? where id = ?",
        (dumps({"processing_started_at": old}), story_id),
    )
    # Will fail quickly in retry because no original recording, or move to PROCESSING->FAILED.
    res = client.post(f"/stories/{story_id}/retry", headers=headers)
    assert res.status_code == 200
    assert res.json()["status"] == "PROCESSING"


def test_member_deletion_removes_artifacts_and_work_dir(client, tmp_path):
    headers, teller_id, story = _create_story(client)
    wav = tmp_path / "a.wav"
    write_tone_wav(wav, seconds=12, freq=180)
    client.post(
        f"/ask/{story['elder_token']}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(f"/ask/{story['elder_token']}/answer", files={"file": ("a.wav", wav.read_bytes(), "audio/wav")})

    work_dir = get_settings().data_dir / "work" / story["id"]
    assert work_dir.exists()
    assert get_db().one("select story_id from processing_artifacts where story_id = ?", (story["id"],)) is not None

    res = client.delete(f"/members/{teller_id}/data", headers=headers)
    assert res.status_code == 200
    assert not work_dir.exists()
    assert get_db().one("select story_id from processing_artifacts where story_id = ?", (story["id"],)) is None
    row = get_db().one("select pipeline_json, sentences_json from stories where id = ?", (story["id"],))
    assert row["pipeline_json"] is None
    assert row["sentences_json"] is None


def test_fallback_cut_always_lands_on_sentence_end():
    words = [
        {"text": "First", "start": 0.0, "end": 0.5},
        {"text": "sentence.", "start": 0.6, "end": 1.4},
        {"text": "Second", "start": 1.5, "end": 2.1},
        {"text": "part", "start": 2.2, "end": 2.8},
        {"text": "continues", "start": 3.8, "end": 4.5},  # long pause mid-sentence!
        {"text": "here.", "start": 4.6, "end": 5.2},
        {"text": "Third", "start": 5.3, "end": 5.9},
        {"text": "sentence", "start": 6.0, "end": 6.8},
        {"text": "ends.", "start": 6.9, "end": 7.6},
        {"text": "Final", "start": 7.8, "end": 8.5},
        {"text": "ending.", "start": 8.6, "end": 9.5},
    ]
    sentences = words_to_sentences(words)
    cut_ms = fallback_cut_ms(words, 9500, sentences=sentences)
    sentence_ends_ms = {int(float(s["end"]) * 1000) for s in sentences}
    assert cut_ms in sentence_ends_ms
    assert cut_ms == 5200


def test_sample_endpoint_exposes_part2_and_real_audio_flag(client):
    res = client.get("/sample")
    assert res.status_code == 200
    body = res.json()
    assert "part1_url" in body
    assert "part2_url" in body
    assert "using_real_audio" in body
    assert isinstance(body["using_real_audio"], bool)
