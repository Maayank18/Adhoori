from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.db import get_db, new_id, utcnow
from app.errors import AppError
from app.services import sarvam


def test_sqlite_wal_and_busy_timeout_configured():
    db = get_db()
    conn = db.connect()
    try:
        mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
        busy = conn.execute("PRAGMA busy_timeout").fetchone()[0]
    finally:
        conn.close()
    assert str(mode).lower() == "wal"
    assert int(busy) >= 15000


def test_call_sarvam_retries_once_on_transient_timeout():
    attempts = {"n": 0}

    def flaky():
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise TimeoutError("Read timed out")
        return "ok"

    assert sarvam._call_sarvam(flaky, retries=1) == "ok"
    assert attempts["n"] == 2


def test_call_sarvam_maps_persistent_timeout_to_504():
    def always_timeout():
        raise TimeoutError("Connect timed out")

    with pytest.raises(AppError) as exc_info:
        sarvam._call_sarvam(always_timeout, retries=0, timeout_message="Custom timeout")
    assert exc_info.value.status_code == 504
    assert exc_info.value.code == "ai_timeout"
    assert "Custom timeout" in exc_info.value.message


def test_heirloom_retry_endpoint_permissions_and_recovery(client: TestClient):
    fam = client.post(
        "/families",
        json={"family_name": "Timeout Test Fam", "member_name": "Asha", "relation": "Host", "language": "hi-IN"},
    )
    assert fam.status_code == 200
    data = fam.json()
    token = data["access_token"]
    fam_id = data["family"]["id"]
    member_id = data["member"]["id"]

    # Create a FAILED heirloom owned by Asha
    hid = new_id()
    get_db().execute(
        """
        insert into heirlooms (
          id, family_id, author_id, photo_path, title, doc_kind, source_language, year_label,
          status, translations_json, narrations_json, prism_json, error, created_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            hid,
            fam_id,
            member_id,
            f"{fam_id}/heirlooms/{hid}/scan.jpg",
            "1978 Card",
            "wedding_card",
            "hi-IN",
            "1978",
            "FAILED",
            "{}",
            "{}",
            "{}",
            "Document scan timed out.",
            utcnow(),
        ),
    )

    # Second member cannot retry someone else's heirloom
    join_code = client.get("/families/join-code", headers={"Authorization": f"Bearer {token}"}).json()["code"]
    other = client.post(
        "/families/join",
        json={"code": join_code, "member_name": "Ravi", "relation": "Son", "circle": "family"},
    ).json()
    other_res = client.post(f"/heirlooms/{hid}/retry", headers={"Authorization": f"Bearer {other['access_token']}"})
    assert other_res.status_code == 403

    # Author can retry; status resets and background mock scan runs
    retry_res = client.post(f"/heirlooms/{hid}/retry", headers={"Authorization": f"Bearer {token}"})
    assert retry_res.status_code == 200
    assert retry_res.json()["status"] in {"PROCESSING", "READY"}
    assert retry_res.json()["error"] is None
