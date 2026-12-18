"""SEC-001: the backend must not reflect a foreign origin with credentials on cross-site requests."""

import httpx

BASE_URL = "http://localhost:8001/api"


def api_url(path: str = "") -> str:
    return f"{BASE_URL}{path}"


def test_options_preflight_does_not_echo_evil_origin():
    resp = httpx.options(
        api_url("/filings"),
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
        timeout=30.0,
    )
    acao = resp.headers.get("access-control-allow-origin")
    acac = resp.headers.get("access-control-allow-credentials")
    assert acao != "https://evil.example", f"ACAO echoed evil origin: {resp.headers}"
    assert acac != "true", f"ACAC true for evil origin: {resp.headers}"


def test_me_with_foreign_origin_and_cookie_has_no_app_acao():
    resp = httpx.get(
        api_url("/auth/me"),
        headers={"Origin": "https://evil.example"},
        cookies={"doj_session": "test-civilian-session-token"},
        timeout=30.0,
    )
    acao = resp.headers.get("access-control-allow-origin")
    # The app itself adds no ACAO for a disallowed origin (ingress-level "*" is a separate, non-app layer
    # and would appear without allow-credentials; here we just assert the app doesn't echo the exact origin).
    assert acao != "https://evil.example", f"status={resp.status_code} headers={dict(resp.headers)}"
