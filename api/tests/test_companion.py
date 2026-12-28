from __future__ import annotations

import httpx

from app.services import groq_chat


def test_companion_status_hides_secrets(client):
    fam = client.post(
        "/families",
        json={"family_name": "Solo", "member_name": "Mayank", "relation": "Host", "language": "hi-IN"},
    ).json()
    res = client.get("/companion/status", headers={"Authorization": f"Bearer {fam['access_token']}"})
    assert res.status_code == 200
    body = res.json()
    assert body["enabled"] is True
    assert "api_key" not in str(body).lower()
    assert "gsk_" not in str(body)


def test_companion_turn_mock_mode_and_empty_guard(client):
    fam = client.post(
        "/families",
        json={"family_name": "Solo", "member_name": "Mayank", "relation": "Host", "language": "en-IN"},
    ).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}

    empty = client.post("/companion/turn", headers=headers, data={"text_content": "   ", "language": "en-IN"})
    assert empty.status_code == 400

    ok = client.post(
        "/companion/turn",
        headers=headers,
        data={"text_content": "I remembered sitting on the roof during monsoon.", "language": "en-IN"},
    )
    assert ok.status_code == 200
    data = ok.json()
    assert data["reply_text"]
    assert data["user_text"] == "I remembered sitting on the roof during monsoon."
    assert data["voice_mode"] in {"bulbul", "text", "my_clone"}


def test_groq_key_rotation_on_rate_limit(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k1")
    monkeypatch.setenv("GROQ_API_KEY_FALLBACK", "k2")
    monkeypatch.setenv("MOCK_AI", "false")
    from app.config import get_settings

    get_settings.cache_clear()
    seen_auth: list[str] = []

    class FakeResp:
        def __init__(self, code: int, payload: dict):
            self.status_code = code
            self._payload = payload

        def json(self):
            return self._payload

    class FakeClient:
        def __init__(self, **_kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def post(self, _url, headers, **_kwargs):
            seen_auth.append(headers["Authorization"])
            if headers["Authorization"] == "Bearer k1":
                return FakeResp(429, {"error": "rate_limit"})
            return FakeResp(200, {"choices": [{"message": {"content": "Hello from fallback key!"}}]})

    monkeypatch.setattr(httpx, "Client", FakeClient)
    out = groq_chat.generate_companion_reply("Hi", user_name="Mayank", language="en-IN")
    assert out["provider"] == "groq"
    assert out["text"] == "Hello from fallback key!"
    assert seen_auth == ["Bearer k1", "Bearer k2"]
