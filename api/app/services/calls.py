from __future__ import annotations

from datetime import timedelta
from typing import Any

from app.config import get_settings
from app.errors import AppError
from app.services.budget import check_and_record


def livekit_configured() -> bool:
    settings = get_settings()
    return bool(settings.livekit_url and settings.livekit_api_key and settings.livekit_api_secret)


def create_join_token(room: str, identity: str, name: str) -> dict[str, str]:
    settings = get_settings()
    if settings.mock_calls or not livekit_configured():
        return {
            "token": f"mock.{room}.{identity}",
            "url": settings.livekit_url or "mock://local",
            "room": room,
            "mock": "true",
        }
    check_and_record("livekit_token", units=1)
    from livekit import api

    token = (
        api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(identity)
        .with_name(name)
        .with_ttl(timedelta(minutes=10))
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=room,
                can_publish=True,
                can_subscribe=True,
                can_publish_sources=["microphone"],
            )
        )
        .to_jwt()
    )
    return {"token": token, "url": settings.livekit_url, "room": room, "mock": "false"}


def verify_webhook(body: str, auth_header: str | None) -> Any:
    settings = get_settings()
    if settings.mock_calls or not livekit_configured():
        raise AppError("webhook_unconfigured", "LiveKit webhooks are not configured.", 400)
    if not auth_header:
        raise AppError("unauthorized", "Missing LiveKit signature.", 401)
    from livekit.api import TokenVerifier, WebhookReceiver

    receiver = WebhookReceiver(TokenVerifier(settings.livekit_api_key, settings.livekit_api_secret))
    try:
        return receiver.receive(body, auth_header)
    except Exception as exc:  # noqa: BLE001
        raise AppError("unauthorized", "Invalid LiveKit webhook signature.", 401) from exc
