from pathlib import Path

from app.services.audio import write_tone_wav


def _family(client):
    response = client.post(
        "/families",
        json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"},
    )
    assert response.status_code == 200, response.text
    data = response.json()
    return data["access_token"], data["member"]["id"]


def _photo(client, token):
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    response = client.post(
        "/photos",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("family.png", png, "image/png")},
    )
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _story(client, token, photo_id):
    tag = client.post(
        f"/photos/{photo_id}/tags",
        headers={"Authorization": f"Bearer {token}"},
        json={"x": 0.4, "y": 0.5, "name": "Nani", "relation": "grandmother", "language": "ta-IN"},
    )
    assert tag.status_code == 200, tag.text
    teller_id = tag.json()["member"]["id"]
    story = client.post(
        "/stories",
        headers={"Authorization": f"Bearer {token}"},
        json={"photo_id": photo_id, "teller_id": teller_id, "question": "What happened on your wedding day?"},
    )
    assert story.status_code == 200, story.text
    return story.json()


def _answer(client, elder_token, tmp_path: Path, granted: bool = True):
    wav = tmp_path / "answer.wav"
    write_tone_wav(wav, seconds=12, freq=180)
    consent = client.post(
        f"/ask/{elder_token}/consent",
        data={"granted": str(granted).lower()},
        files={"file": ("consent.wav", wav.read_bytes(), "audio/wav")},
    )
    assert consent.status_code == 200, consent.text
    answer = client.post(
        f"/ask/{elder_token}/answer",
        files={"file": ("answer.wav", wav.read_bytes(), "audio/wav")},
    )
    assert answer.status_code == 200, answer.text
    return answer.json()["story_id"]


def test_part2_absent_before_complete(client, tmp_path):
    token, _ = _family(client)
    photo_id = _photo(client, token)
    story = _story(client, token, photo_id)
    story_id = _answer(client, story["elder_token"], tmp_path, granted=True)

    detail = client.get(f"/stories/{story_id}", headers={"Authorization": f"Bearer {token}"})
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert body["status"] == "ADHOORI"
    assert "part1" in body["audio"]
    assert "part2" not in body["audio"]
    assert "original" not in body["audio"]
    assert "transcript_part2" not in body
    assert "पेटी" not in (body.get("transcript_part1") or "")
    assert "चिट्ठी" not in (body.get("transcript_part1") or "")


def test_consent_refused_still_plays_original(client, tmp_path):
    token, _ = _family(client)
    photo_id = _photo(client, token)
    story = _story(client, token, photo_id)
    story_id = _answer(client, story["elder_token"], tmp_path, granted=False)
    detail = client.get(f"/stories/{story_id}", headers={"Authorization": f"Bearer {token}"}).json()
    assert detail["status"] == "ADHOORI"
    assert detail["cloned"] is False
    assert "part1" in detail["audio"]
    assert "part2" not in detail["audio"]


def test_short_call_does_not_unlock(client, tmp_path):
    token, _ = _family(client)
    photo_id = _photo(client, token)
    story = _story(client, token, photo_id)
    story_id = _answer(client, story["elder_token"], tmp_path, granted=True)
    headers = {"Authorization": f"Bearer {token}"}
    started = client.post(f"/stories/{story_id}/call", headers=headers)
    assert started.status_code == 200, started.text
    client.post(f"/stories/{story_id}/call/heartbeat", headers=headers)
    ended = client.post(f"/stories/{story_id}/call/end", headers=headers)
    assert ended.json()["status"] == "ADHOORI"
    detail = client.get(f"/stories/{story_id}", headers=headers).json()
    assert "part2" not in detail["audio"]


def test_error_format_without_token(client):
    response = client.get("/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
