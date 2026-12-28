from __future__ import annotations

import mimetypes
import time
from pathlib import Path

from app.config import get_settings
from app.errors import AppError


ALLOWED_IMAGE = {
    "image/jpeg",
    "image/jpg",
    "image/pjpeg",
    "image/png",
    "image/x-png",
    "image/webp",
    "image/avif",
    "image/heic",
    "image/heif",
}
ALLOWED_AUDIO_PREFIX = ("audio/", "video/webm", "application/octet-stream")
ALLOWED_AUDIO_EXT = {"webm", "mp4", "m4a", "ogg", "wav", "mp3", "aac", "flac"}


def safe_audio_ext(filename: str | None) -> str:
    if filename and "." in filename:
        ext = filename.rsplit(".", 1)[-1].strip().lower()
        if ext in ALLOWED_AUDIO_EXT:
            return ext
    return "webm"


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

    def exists(self, relative: str) -> bool:
        try:
            return self.resolve(relative).exists()
        except AppError:
            return False

    def resolve(self, relative: str) -> Path:
        root = self.root.resolve()
        path = (root / relative).resolve()
        if not path.is_relative_to(root):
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


class SupabaseStorage(Storage):
    """Durable object storage backed by Supabase Storage."""

    def __init__(self) -> None:
        settings = get_settings()
        from supabase import create_client
        from supabase.lib.client_options import SyncClientOptions

        self.bucket = settings.supabase_storage_bucket or "adhoori"
        # Default storage3 timeout is only 20s; raise to 60s so mobile audio/photo uploads don't time out.
        opts = SyncClientOptions(storage_client_timeout=60)
        self.client = create_client(settings.supabase_url, settings.supabase_service_key, options=opts)
        self.store = self.client.storage.from_(self.bucket)
        # Keep local root available for any non-remote helper callers.
        self.root = settings.data_dir / "files"
        self.root.mkdir(parents=True, exist_ok=True)

    def _clean(self, relative: str) -> str:
        cleaned = relative.replace("\\", "/").lstrip("/")
        if ".." in cleaned.split("/"):
            raise AppError("forbidden", "Invalid file path", 403)
        return cleaned

    @staticmethod
    def _is_transient(exc: Exception) -> bool:
        name = type(exc).__name__.lower()
        msg = str(exc).lower()
        return any(tok in name or tok in msg for tok in ("timeout", "timed out", "connection", "502", "503", "504", "reset"))

    def save(self, relative: str, data: bytes) -> str:
        key = self._clean(relative)
        opts = {"content-type": self.content_type(key), "upsert": "true"}
        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                self.store.upload(key, data, file_options=opts)
                return key
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                if attempt == 0 and self._is_transient(exc):
                    time.sleep(0.8)
                    continue
                raise AppError("storage_timeout", "Uploading media took too long. Please retry in a moment.", 504) if self._is_transient(exc) else exc
        raise last_exc  # pragma: no cover

    def read(self, relative: str) -> bytes:
        key = self._clean(relative)
        data = None
        for attempt in range(2):
            try:
                data = self.store.download(key)
                break
            except Exception as exc:  # noqa: BLE001
                if attempt == 0 and self._is_transient(exc):
                    time.sleep(0.5)
                    continue
                if self._is_transient(exc):
                    raise AppError("storage_timeout", "Loading media took too long. Please retry.", 504) from exc
                raise AppError("not_found", "File not found", 404) from exc
        if not data:
            raise AppError("not_found", "File not found", 404)
        return data

    def exists(self, relative: str) -> bool:
        try:
            self.read(relative)
            return True
        except AppError:
            return False

    def delete_prefix(self, prefix: str) -> None:
        folder = self._clean(prefix).rstrip("/")
        try:
            items = self.store.list(folder) or []
            keys = [f"{folder}/{item['name']}" for item in items if item.get("name")]
            if keys:
                self.store.remove(keys)
        except Exception:
            # Best-effort cleanup; local fallback handles any cache.
            pass
        super().delete_prefix(prefix)


_STORAGE: Storage | None = None


def get_storage() -> Storage:
    global _STORAGE
    if _STORAGE is None:
        if get_settings().use_supabase:
            _STORAGE = SupabaseStorage()
        else:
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
    ct = (content_type or "").split(";", 1)[0].strip().lower()
    if ct and ct not in ALLOWED_IMAGE and ct != "application/octet-stream":
        raise AppError("invalid_file", "Please upload a JPEG, PNG, WebP, or HEIC photo.")


def check_audio(size: int) -> None:
    settings = get_settings()
    if size <= 0:
        raise AppError("invalid_file", "The recording is empty.")
    if size > settings.max_audio_mb * 1024 * 1024:
        raise AppError("too_large", f"Recording must be under {settings.max_audio_mb} MB.", 413)
