from __future__ import annotations

import pytest

from app.config import Settings
from app.errors import AppError
from app.storage import get_storage, safe_audio_ext


def test_primary_app_url_uses_first_clean_origin():
    s = Settings(app_url=" https://adhoori-smoky.vercel.app/ , https://backup.vercel.app ")
    assert s.primary_app_url == "https://adhoori-smoky.vercel.app"


def test_safe_audio_ext_blocks_dangerous_extensions():
    assert safe_audio_ext("evil.html") == "webm"
    assert safe_audio_ext("foo/../../secret.py") == "webm"
    assert safe_audio_ext("note.MP4") == "mp4"
    assert safe_audio_ext("clip.wav") == "wav"
    assert safe_audio_ext(None) == "webm"


def test_storage_resolve_blocks_sibling_prefix_traversal():
    storage = get_storage()
    with pytest.raises(AppError):
        storage.resolve("../files_evil/secret.wav")
    with pytest.raises(AppError):
        storage.resolve("../../etc/passwd")


def test_security_headers_present_on_responses(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
