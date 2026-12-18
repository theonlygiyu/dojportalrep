"""SEC-004: state-changing /api calls require the X-DOJ-Request header; GET does not."""

import httpx

BASE_URL = "http://localhost:8001/api"


def api_url(path: str = "") -> str:
    return f"{BASE_URL}{path}"

CIV_COOKIE = {"doj_session": "test-civilian-session-token"}
JUDGE_COOKIE = {"doj_session": "test-judge-session-token"}
HDR = {"X-DOJ-Request": "1"}


def test_post_filings_without_header_is_blocked():
    body = {
        "filing_type": "RSO",
        "title": "tscheck-csrf-no-header",
        "defendant": "TSCHECK Defendant",
        "charges": ["N/A"],
        "description": "tscheck csrf probe",
        "location": "Test",
        "links": [],
    }
    resp = httpx.post(api_url("/filings"), json=body, cookies=CIV_COOKIE, timeout=30.0)
    assert resp.status_code == 403
    assert resp.json()["detail"] == "Request blocked: missing security header"


def test_post_filings_with_header_works_and_is_cleaned_up():
    body = {
        "filing_type": "RSO",
        "title": "tscheck-csrf-with-header",
        "defendant": "TSCHECK Defendant",
        "charges": ["N/A"],
        "description": "tscheck csrf probe",
        "location": "Test",
        "links": [],
    }
    resp = httpx.post(api_url("/filings"), json=body, cookies=CIV_COOKIE, headers=HDR, timeout=30.0)
    assert resp.status_code == 201, resp.text
    case = resp.json()
    assert case["title"] == "tscheck-csrf-with-header"

    # GET needs no header
    get_resp = httpx.get(api_url(f"/cases/{case['id']}"), cookies=CIV_COOKIE, timeout=30.0)
    assert get_resp.status_code == 200

    # cleanup: delete directly via DB would be out of scope here; mark closed isn't available to civilian.
    # Clean up performed by the dedicated cleanup test below (judge can access via case id tracked here).
    import json
    import pathlib

    tmp = pathlib.Path("/tmp/tscheck_csrf_created_case.json")
    tmp.write_text(json.dumps({"id": case["id"]}))


def test_review_attachments_logout_delete_require_header_then_cleanup():
    tmp_path = __import__("pathlib").Path("/tmp/tscheck_csrf_created_case.json")
    data = __import__("json").loads(tmp_path.read_text())
    case_id = data["id"]

    # PUT review without header -> 403
    resp = httpx.put(
        api_url(f"/filings/{case_id}/review"),
        json={"decision": "Approved", "notes": "tscheck"},
        cookies=JUDGE_COOKIE,
        timeout=30.0,
    )
    assert resp.status_code == 403
    assert resp.json()["detail"] == "Request blocked: missing security header"

    # with header -> works
    resp = httpx.put(
        api_url(f"/filings/{case_id}/review"),
        json={"decision": "Approved", "notes": "tscheck"},
        cookies=JUDGE_COOKIE,
        headers=HDR,
        timeout=30.0,
    )
    assert resp.status_code == 200, resp.text

    # POST attachments without header -> 403
    resp = httpx.post(
        api_url(f"/filings/{case_id}/attachments"),
        files={"files": ("tscheck.png", b"\x89PNG\r\n\x1a\nfakepngdata", "image/png")},
        cookies=JUDGE_COOKIE,
        timeout=30.0,
    )
    assert resp.status_code == 403
    assert resp.json()["detail"] == "Request blocked: missing security header"

    # POST /auth/logout without header -> 403
    resp = httpx.post(api_url("/auth/logout"), cookies=JUDGE_COOKIE, timeout=30.0)
    assert resp.status_code == 403
    assert resp.json()["detail"] == "Request blocked: missing security header"

    # cleanup: delete the filing we created, directly in Mongo (cases have no DELETE for civilians;
    # judges have no delete-filing endpoint either per routers inspected -> use DB cleanup helper).
    import asyncio

    from lib.db import db

    async def _cleanup():
        await db.cases.delete_one({"id": case_id, "filed_by_id": "test-civ"})

    asyncio.get_event_loop().run_until_complete(_cleanup())
    tmp_path.unlink(missing_ok=True)


def test_delete_cases_requires_header_when_endpoint_exists():
    """DELETE /api/cases/{id}: verify CSRF guard fires before any auth/role check for a bogus id."""
    resp = httpx.delete(api_url("/cases/tscheck-nonexistent-id"), cookies=JUDGE_COOKIE, timeout=30.0)
    # Whether or not the route exists, the CSRF middleware runs before routing for any /api DELETE.
    assert resp.status_code == 403
    assert resp.json()["detail"] == "Request blocked: missing security header"
