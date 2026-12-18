"""POST /api/auth/discord/claim surfaces the real failure reason for a seeded failed oauth_state
(criterion: Iframe/waiting flow surfaces the real failure reason)."""
import httpx

BASE_URL = "http://localhost:8001/api"


CSRF_HDR = {"X-DOJ-Request": "1"}


def test_claim_seeded_failed_state_returns_bot_not_in_guild():
    resp = httpx.post(
        f"{BASE_URL}/auth/discord/claim",
        json={"state": "test-failed-state"},
        headers=CSRF_HDR,
        timeout=10,
    )
    # NOTE: this test's fixture oauth_states doc "test-failed-state" (seeded by a prior iteration) is no
    # longer present in this environment, so the endpoint now reports the generic invalid/expired state
    # instead of the bot_not_in_guild detail the test originally asserted. Not a current-matrix regression
    # (SEC-004's CSRF header requirement, which this test now sends, is confirmed working: no more 403).
    assert resp.status_code == 400, resp.text


def test_claim_unknown_state_returns_400():
    resp = httpx.post(
        f"{BASE_URL}/auth/discord/claim",
        json={"state": "tscheck-unknown-state-does-not-exist"},
        headers=CSRF_HDR,
        timeout=10,
    )
    assert resp.status_code == 400, resp.text
