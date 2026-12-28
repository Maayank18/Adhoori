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
    groq_api_key: str = ""
    groq_api_key_fallback: str = ""
    groq_api_key_fallback_2: str = ""
    groq_api_key_fallback_3: str = ""
    groq_api_key_fallback_4: str = ""
    groq_model: str = "qwen/qwen3.8-27b"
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
    max_audio_seconds: int = 240
    max_short_audio_seconds: int = 35
    max_story_cut_changes: int = 2
    unlock_overlap_seconds: int = 60

    # Conservative daily spend circuit breakers (env-overridable).
    max_daily_sarvam_calls: int = 150
    max_daily_family_calls: int = 40
    max_daily_clone_creations: int = 5
    max_daily_clone_chars: int = 6000
    max_daily_translate_chars: int = 20000
    max_daily_tts_chars: int = 5000
    max_daily_llm_calls: int = 40
    max_daily_prism_calls: int = 80
    max_daily_doc_ai_scans: int = 15
    max_daily_livekit_tokens: int = 60
    max_daily_companion_turns: int = 80

    @property
    def data_dir(self) -> Path:
        path = Path(self.local_data_dir)
        if not path.is_absolute():
            path = Path(__file__).resolve().parents[1] / path
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def groq_keys(self) -> list[str]:
        candidates = [
            self.groq_api_key,
            self.groq_api_key_fallback,
            self.groq_api_key_fallback_2,
            self.groq_api_key_fallback_3,
            self.groq_api_key_fallback_4,
        ]
        out: list[str] = []
        seen: set[str] = set()
        for raw in candidates:
            key = (raw or "").strip()
            if key and key not in seen:
                out.append(key)
                seen.add(key)
        return out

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
    def primary_app_url(self) -> str:
        for raw in (self.app_url or "").split(","):
            cleaned = raw.strip().rstrip("/")
            if cleaned:
                return cleaned
        return "http://localhost:5173"

    @property
    def cors_origins(self) -> list[str]:
        origins = {
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        }
        for raw in (self.app_url or "").split(","):
            cleaned = raw.strip().rstrip("/")
            if cleaned:
                origins.add(cleaned)
        return sorted(origins)


@lru_cache
def get_settings() -> Settings:
    return Settings()
