from __future__ import annotations

import mimetypes
from pathlib import Path

from app.config import get_settings
from app.errors import AppError


ALLOWED_IMAGE = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}
ALLOWED_AUDIO_PREFIX = ("audio/", "video/webm", "application/octet-stream")


class Storage:
    def __init__(self) -> None:
        self.root = get_settings().data_dir / "files"
        self.root.mkdir(parents=True, exist_ok=True)

    def save(self, relative: str, data: bytes) -> str:
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return relative.replace("\\", "/")

    def read(self, relative: str) -> bytes:
        path = self.resolve(relative)
        if not path.exists():
            raise AppError("not_found", "File not found", 404)
        return path.read_bytes()

    def resolve(self, relative: str) -> Path:
        path = (self.root / relative).resolve()
        if not str(path).startswith(str(self.root.resolve())):
            raise AppError("forbidden", "Invalid file path", 403)
        return path

    def delete_prefix(self, prefix: str) -> None:
        folder = self.root / prefix
        if folder.exists() and folder.is_dir():
            for child in folder.rglob("*"):
                if child.is_file():
                    child.unlink()

    def content_type(self, relative: str) -> str:
        guessed, _ = mimetypes.guess_type(relative)
        return guessed or "application/octet-stream"


_STORAGE: Storage | None = None


def get_storage() -> Storage:
    global _STORAGE
    if _STORAGE is None:
        _STORAGE = Storage()
    return _STORAGE


def reset_storage() -> None:
    global _STORAGE
    _STORAGE = None


def check_image(content_type: str | None, size: int) -> None:
    settings = get_settings()
    if size <= 0:
        raise AppError("invalid_file", "The photo is empty.")
    if size > settings.max_photo_mb * 1024 * 1024:
        raise AppError("too_large", f"Photo must be under {settings.max_photo_mb} MB.", 413)
    if content_type and content_type not in ALLOWED_IMAGE and content_type != "application/octet-stream":
        raise AppError("invalid_file", "Please upload a JPEG, PNG or WebP photo.")


def check_audio(size: int) -> None:
    settings = get_settings()
    if size <= 0:
        raise AppError("invalid_file", "The recording is empty.")
    if size > settings.max_audio_mb * 1024 * 1024:
        raise AppError("too_large", f"Recording must be under {settings.max_audio_mb} MB.", 413)
