"""SEC-002: SVG uploads rejected; content type decided by extension, not client-claimed part type;
security headers on download; filename sanitisation."""

import asyncio

import httpx

BASE_URL = "http://localhost:8001/api"


def api_url(path: str = "") -> str:
    return f"{BASE_URL}{path}"
from lib.db import db

JUDGE_COOKIE = {"doj_session": "test-judge-session-token"}
HDR = {"X-DOJ-Request": "1"}

SVG_BODY = b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def _create_filing(title: str) -> dict:
    body = {
        "filing_type": "RSO",
        "title": title,
        "defendant": "TSCHECK Defendant",
        "charges": ["N/A"],
        "description": "tscheck svg probe",
        "location": "Test",
        "links": [],
    }
    resp = httpx.post(api_url("/filings"), json=body, cookies=JUDGE_COOKIE, headers=HDR, timeout=30.0)
    assert resp.status_code == 201, resp.text
    return resp.json()


def _cleanup(case_id: str):
    async def _d():
        await db.cases.delete_one({"id": case_id})

    asyncio.get_event_loop().run_until_complete(_d())


def test_svg_extension_rejected_with_415():
    case = _create_filing("tscheck-svg-reject")
    try:
        resp = httpx.post(
            api_url(f"/filings/{case['id']}/attachments"),
            files={"files": ("x.svg", SVG_BODY, "image/svg+xml")},
            cookies=JUDGE_COOKIE,
            headers=HDR,
            timeout=30.0,
        )
        assert resp.status_code == 415, resp.text
    finally:
        _cleanup(case["id"])


def test_png_extension_with_svg_content_type_claim_stored_and_served_as_png():
    case = _create_filing("tscheck-png-svg-spoof")
    try:
        # Client claims image/svg+xml in the multipart part, body is SVG markup, but extension is .png
        resp = httpx.post(
            api_url(f"/filings/{case['id']}/attachments"),
            files={"files": ("x.png", SVG_BODY, "image/svg+xml")},
            cookies=JUDGE_COOKIE,
            headers=HDR,
            timeout=30.0,
        )
        assert resp.status_code == 200, resp.text
        updated = resp.json()
        att = [a for a in updated["attachments"] if not a.get("is_deleted")][-1]
        assert att["content_type"] == "image/png", att

        dl = httpx.get(
            api_url(f"/filings/{case['id']}/attachments/{att['id']}"), cookies=JUDGE_COOKIE, timeout=30.0
        )
        assert dl.status_code == 200
        assert dl.headers.get("content-type", "").startswith("image/png")
        assert dl.headers.get("x-content-type-options") == "nosniff"
        assert "sandbox" in dl.headers.get("content-security-policy", "")
    finally:
        _cleanup(case["id"])


def test_docx_download_has_attachment_disposition():
    case = _create_filing("tscheck-docx-disposition")
    try:
        resp = httpx.post(
            api_url(f"/filings/{case['id']}/attachments"),
            files={"files": ("report.docx", b"PK\x03\x04fake docx bytes", "application/octet-stream")},
            cookies=JUDGE_COOKIE,
            headers=HDR,
            timeout=30.0,
        )
        assert resp.status_code == 200, resp.text
        att = [a for a in resp.json()["attachments"] if not a.get("is_deleted")][-1]
        dl = httpx.get(
            api_url(f"/filings/{case['id']}/attachments/{att['id']}"), cookies=JUDGE_COOKIE, timeout=30.0
        )
        assert dl.status_code == 200
        assert dl.headers.get("content-disposition", "").startswith("attachment")
    finally:
        _cleanup(case["id"])


def test_filename_with_crlf_and_quotes_is_sanitised():
    case = _create_filing("tscheck-filename-sanitise")
    try:
        malicious_name = 'evil"\r\nX-Injected: true\r\n.png'
        resp = httpx.post(
            api_url(f"/filings/{case['id']}/attachments"),
            files={"files": (malicious_name, PNG_MAGIC, "image/png")},
            cookies=JUDGE_COOKIE,
            headers=HDR,
            timeout=30.0,
        )
        assert resp.status_code == 200, resp.text
        att = [a for a in resp.json()["attachments"] if not a.get("is_deleted")][-1]
        # No raw control chars or quotes survive sanitisation (httpx itself percent-encodes CR/LF before
        # it ever reaches the server, so this also confirms no double-decoding re-introduces them).
        assert "\r" not in att["filename"] and "\n" not in att["filename"] and '"' not in att["filename"]

        dl = httpx.get(
            api_url(f"/filings/{case['id']}/attachments/{att['id']}"), cookies=JUDGE_COOKIE, timeout=30.0
        )
        assert dl.status_code == 200
        cd = dl.headers.get("content-disposition", "")
        # The header value is a single well-formed line: no raw CR/LF, and the quoted segment is closed
        # (no unescaped '"' breaking out of the filename="..." token).
        assert "\r" not in cd and "\n" not in cd
        assert cd.count('"') == 2
    finally:
        _cleanup(case["id"])
