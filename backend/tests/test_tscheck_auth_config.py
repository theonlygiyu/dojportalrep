"""GET /api/auth/config returns configured=true and a bot_invite_url (criterion: GET /api/auth/config)."""
import httpx

BASE_URL = "http://localhost:8001/api"


def test_auth_config_configured_with_bot_invite_url():
    resp = httpx.get(f"{BASE_URL}/auth/config", timeout=10)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["configured"] is True, body
    assert body.get("missing") == []
    assert body.get("bot_invite_url"), body
    assert body["bot_invite_url"].startswith("https://discord.com/oauth2/authorize")
    assert "scope=bot" in body["bot_invite_url"]
