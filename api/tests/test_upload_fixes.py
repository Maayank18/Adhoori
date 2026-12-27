from __future__ import annotations

from app.config import Settings
from app.errors import AppError
from app.storage import check_image
import pytest


def test_cors_origins_handles_comma_list_and_trailing_slashes():
    s = Settings(app_url="https://adhoori-smoky.vercel.app/, https://adhoori-preview.vercel.app ")
    assert "https://adhoori-smoky.vercel.app" in s.cors_origins
    assert "https://adhoori-preview.vercel.app" in s.cors_origins
    assert "http://localhost:5173" in s.cors_origins


@pytest.mark.parametrize("mime", ["image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/x-png", "image/webp", "image/avif", "image/heic"])
def test_check_image_accepts_common_browser_and_phone_mimes(mime):
    check_image(mime, 1024)


def test_check_image_rejects_svg():
    with pytest.raises(AppError):
        check_image("image/svg+xml", 1024)


def test_photo_only_open_memory_succeeds_and_adhoori_requires_audio(client):
    fam = client.post(
        "/families",
        json={"family_name": "Upload Test", "member_name": "Riya", "language": "hi-IN"},
    ).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}
    tiny_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64

    # Photo-only OPEN memory (sent from Doodle Chat Polaroid picker) must succeed!
    r_ok = client.post(
        "/memories",
        headers=headers,
        files={"photo": ("pic.png", tiny_png, "image/png")},
        data={"title": "Shared moment", "kind": "open", "visibility": "all"},
    )
    assert r_ok.status_code == 200, r_ok.text
    body = r_ok.json()
    assert body["status"] == "READY"
    assert body["id"]

    # Photo-only ADHOORI memory must return clean 400 missing_audio (never 422 crash)
    r_adh = client.post(
        "/memories",
        headers=headers,
        files={"photo": ("pic.png", tiny_png, "image/png")},
        data={"title": "Half story", "kind": "adhoori", "visibility": "all"},
    )
    assert r_adh.status_code == 400
    assert r_adh.json()["error"]["code"] == "missing_audio"
