import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MOCK_AI", "true")
    monkeypatch.setenv("MOCK_CALLS", "true")
    monkeypatch.setenv("LOCAL_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("APP_URL", "http://localhost:5173")
    monkeypatch.setenv("API_URL", "http://testserver")
    monkeypatch.setenv("UNLOCK_OVERLAP_SECONDS", "60")

    from app.config import get_settings
    from app.db import reset_db
    from app.main import _EXPENSIVE_HITS, _HITS
    from app.storage import reset_storage

    get_settings.cache_clear()
    reset_db()
    reset_storage()
    _HITS.clear()
    _EXPENSIVE_HITS.clear()

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client

    get_settings.cache_clear()
    reset_db()
    reset_storage()
    _HITS.clear()
    _EXPENSIVE_HITS.clear()
