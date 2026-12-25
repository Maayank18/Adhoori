from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    sarvam_api_key: str = ""
    supabase_url: str = ""
    supabase_service_key: str = ""
    supabase_storage_bucket: str = "adhoori"
    livekit_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""
    media_secret: str = ""
    app_url: str = "http://localhost:5173"
    api_url: str = "http://localhost:8000"
    mock_ai: bool = True
    mock_calls: bool = True
    local_data_dir: str = "./data"
    elder_link_hours: int = 72
    signed_url_seconds: int = 120
    max_photo_mb: int = 8
    max_audio_mb: int = 20
    unlock_overlap_seconds: int = 60

    @property
    def data_dir(self) -> Path:
        path = Path(self.local_data_dir)
        if not path.is_absolute():
            path = Path(__file__).resolve().parents[1] / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def use_supabase(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_key)

    @property
    def is_demo_mode(self) -> bool:
        return bool(self.mock_ai or self.mock_calls)

    def validate_startup(self) -> None:
        if not (self.mock_ai and self.mock_calls) and not self.media_secret.strip():
            raise RuntimeError("MEDIA_SECRET is required when MOCK_AI or MOCK_CALLS is false.")

    @property
    def cors_origins(self) -> list[str]:
        origins = {self.app_url.rstrip("/")}
        origins.add("http://localhost:5173")
        origins.add("http://127.0.0.1:5173")
        return sorted(origins)


@lru_cache
def get_settings() -> Settings:
    return Settings()
