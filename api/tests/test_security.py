import hashlib
import hmac
import time

import pytest

from app.config import get_settings
from app.db import get_db
from app.security import public_media_url, sign_media
from app.services.audio import write_tone_wav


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
    return headers, story


def test_validate_startup_requires_media_secret_outside_mock_mode(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setenv("MOCK_CALLS", "true")
    monkeypatch.setenv("MEDIA_SECRET", "")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="MEDIA_SECRET"):
        get_settings().validate_startup()

    monkeypatch.setenv("MEDIA_SECRET", "a-very-strong-random-secret-key-for-tests-123456")
    get_settings.cache_clear()
    get_settings().validate_startup()


def test_media_signature_cannot_be_forged_with_public_urls(client, tmp_path):
    headers, story = _create_story(client)
    wav = tmp_path / "a.wav"
    write_tone_wav(wav, seconds=12, freq=180)
    client.post(
        f"/ask/{story['elder_token']}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(f"/ask/{story['elder_token']}/answer", files={"file": ("a.wav", wav.read_bytes(), "audio/wav")})
    row = get_db().one("select path from audio where story_id = ? and kind = 'part2'", (story["id"],))
    assert row is not None
    # Randomized filename is not predictable "part2.wav".
    assert not row["path"].endswith("/part2.wav")

    # Forging using api_url + app_url must fail.
    exp = int(time.time()) + 120
    public_secret = get_settings().api_url + get_settings().app_url
    forged_sig = hmac.new(public_secret.encode(), f"{row['path']}:{exp}".encode(), hashlib.sha256).hexdigest()
    res = client.get(f"/media/{row['path']}?exp={exp}&sig={forged_sig}")
    assert res.status_code == 403


def test_media_never_serves_consent_files(client, tmp_path):
    _, story = _create_story(client)
    wav = tmp_path / "c.wav"
    write_tone_wav(wav, seconds=2, freq=180)
    res = client.post(
        f"/ask/{story['elder_token']}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", wav.read_bytes(), "audio/wav")},
    )
    assert res.status_code == 200
    consent_row = get_db().one("select audio_path from consents where story_id = ?", (story["id"],))
    assert consent_row and consent_row["audio_path"]

    signed_url = public_media_url(consent_row["audio_path"]).replace("http://testserver", "")
    assert client.get(signed_url).status_code == 403

    # Even legacy consent.webm path signed directly is blocked.
    exp = int(time.time()) + 120
    sig = sign_media("fam/story/consent.webm", exp)
    assert client.get(f"/media/fam/story/consent.webm?exp={exp}&sig={sig}").status_code == 403


def test_consent_granted_requires_audio(client):
    _, story = _create_story(client)
    res = client.post(f"/ask/{story['elder_token']}/consent", data={"granted": "true"})
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "consent_audio_required"

    refused = client.post(f"/ask/{story['elder_token']}/consent", data={"granted": "false"})
    assert refused.status_code == 200
    assert refused.json()["granted"] is False
