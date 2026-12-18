"""Regression: judge session cookie grants /api/auth/me judge role and /api/cases access with
seeded sample cases visible (criterion: judge session flow still works)."""
import httpx

BASE_URL = "http://localhost:8001/api"
JUDGE_COOKIE = {"doj_session": "test-judge-session-token"}


def test_judge_me_returns_judge_role():
    resp = httpx.get(f"{BASE_URL}/auth/me", cookies=JUDGE_COOKIE, timeout=10)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["role"] == "judge", body
    assert body["discord_username"] == "test_judge"


def test_judge_can_list_cases():
    resp = httpx.get(f"{BASE_URL}/cases", cookies=JUDGE_COOKIE, timeout=10)
    assert resp.status_code == 200, resp.text
    cases = resp.json()
    assert isinstance(cases, list)
    case_numbers = {c["case_number"] for c in cases}
    assert {"SA-2026-0001", "SA-2026-0002", "SA-2026-0003"} & case_numbers, case_numbers


def test_civilian_cannot_list_cases():
    resp = httpx.get(
        f"{BASE_URL}/cases",
        cookies={"doj_session": "test-civilian-session-token"},
        timeout=10,
    )
    assert resp.status_code == 403, resp.text
