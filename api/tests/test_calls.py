from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.db import get_db
from app.routes.calls import _apply_event
from app.services.audio import write_tone_wav


def _setup_adhoori(client, tmp_path):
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
    wav = tmp_path / "a.wav"
    write_tone_wav(wav, seconds=12, freq=180)
    client.post(
        f"/ask/{story['elder_token']}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(f"/ask/{story['elder_token']}/answer", files={"file": ("a.wav", wav.read_bytes(), "audio/wav")})
    return headers, story["id"], story["elder_token"]


def test_heartbeat_counts_live_both_since_overlap(client, tmp_path, monkeypatch):
    headers, story_id, _ = _setup_adhoori(client, tmp_path)
    monkeypatch.setenv("MOCK_CALLS", "false")
    from app.config import get_settings

    get_settings.cache_clear()

    client.post(f"/stories/{story_id}/call", headers=headers)
    both_since = (datetime.now(timezone.utc) - timedelta(seconds=35)).isoformat()
    get_db().execute(
        "update calls set overlap_seconds = ?, both_since = ?, asker_joined_at = ?, teller_joined_at = ? where story_id = ?",
        (10, both_since, both_since, both_since, story_id),
    )

    res = client.post(f"/stories/{story_id}/call/heartbeat", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert 44 <= body["overlap_seconds"] <= 48
    assert body["status"] == "CALLING"

    # Cross 60s threshold via heartbeat alone (no leave webhook yet).
    both_since_unlock = (datetime.now(timezone.utc) - timedelta(seconds=55)).isoformat()
    get_db().execute("update calls set both_since = ? where story_id = ?", (both_since_unlock, story_id))
    res2 = client.post(f"/stories/{story_id}/call/heartbeat", headers=headers)
    assert res2.status_code == 200
    assert res2.json()["status"] == "COMPLETE"
    assert res2.json()["overlap_seconds"] >= 65


def test_end_call_recalculates_live_overlap_and_prevents_double_count(client, tmp_path, monkeypatch):
    headers, story_id, _ = _setup_adhoori(client, tmp_path)
    monkeypatch.setenv("MOCK_CALLS", "false")
    from app.config import get_settings

    get_settings.cache_clear()

    join = client.post(f"/stories/{story_id}/call", headers=headers).json()
    room = join["room"]
    both_since = (datetime.now(timezone.utc) - timedelta(seconds=25)).isoformat()
    get_db().execute(
        "update calls set overlap_seconds = ?, both_since = ?, asker_joined_at = ?, teller_joined_at = ? where story_id = ?",
        (5, both_since, both_since, both_since, story_id),
    )

    ended = client.post(f"/stories/{story_id}/call/end", headers=headers).json()
    assert ended["status"] == "ADHOORI"
    assert 29 <= ended["overlap_seconds"] <= 33

    # A late leave webhook arrives after End; it must NOT double-count.
    _apply_event(
        SimpleNamespace(
            id="evt-late-leave",
            event="participant_left",
            room=SimpleNamespace(name=room),
            participant=SimpleNamespace(identity="asker-1"),
        )
    )
    row = get_db().one("select overlap_seconds, both_since from calls where story_id = ?", (story_id,))
    assert row["both_since"] is None
    assert 29 <= row["overlap_seconds"] <= 33


def test_end_call_unlocks_if_live_overlap_reaches_threshold(client, tmp_path, monkeypatch):
    headers, story_id, _ = _setup_adhoori(client, tmp_path)
    monkeypatch.setenv("MOCK_CALLS", "false")
    from app.config import get_settings

    get_settings.cache_clear()

    client.post(f"/stories/{story_id}/call", headers=headers)
    both_since = (datetime.now(timezone.utc) - timedelta(seconds=62)).isoformat()
    get_db().execute(
        "update calls set overlap_seconds = ?, both_since = ?, asker_joined_at = ?, teller_joined_at = ? where story_id = ?",
        (0, both_since, both_since, both_since, story_id),
    )
    ended = client.post(f"/stories/{story_id}/call/end", headers=headers).json()
    assert ended["status"] == "COMPLETE"
    assert ended["overlap_seconds"] >= 60


def test_intermediate_webhook_does_not_double_count_overlap(client, tmp_path, monkeypatch):
    headers, story_id, _ = _setup_adhoori(client, tmp_path)
    monkeypatch.setenv("MOCK_CALLS", "false")
    from app.config import get_settings

    get_settings.cache_clear()

    room = client.post(f"/stories/{story_id}/call", headers=headers).json()["room"]
    both_since = (datetime.now(timezone.utc) - timedelta(seconds=20)).isoformat()
    get_db().execute(
        "update calls set overlap_seconds = ?, both_since = ?, asker_joined_at = ?, teller_joined_at = ? where story_id = ?",
        (0, both_since, both_since, both_since, story_id),
    )
    _apply_event(
        SimpleNamespace(
            id="evt-noop",
            event="participant_joined",
            room=SimpleNamespace(name=room),
            participant=SimpleNamespace(identity="observer-1"),
        )
    )
    row = get_db().one("select overlap_seconds, both_since from calls where story_id = ?", (story_id,))
    assert row["overlap_seconds"] == 0
    assert row["both_since"] == both_since
