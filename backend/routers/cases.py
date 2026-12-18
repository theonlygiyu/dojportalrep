import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pymongo.errors import DuplicateKeyError

from lib.auth import current_user, require_judge
from lib.db import db
from models.case import Case, CaseIn, Ruling, RulingIn, event
from models.user import User

router = APIRouter(prefix="/cases", tags=["cases"])


async def _get(case_id: str) -> dict:
    doc = await db.cases.find_one({"id": case_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Case not found")
    return doc


@router.get("", response_model=list[Case])
async def list_cases(
    q: Optional[str] = None,
    status: Optional[str] = None,
    verdict: Optional[str] = None,
    filing_type: Optional[str] = None,
    review: Optional[str] = None,
    _: User = Depends(require_judge),
):
    query: dict = {}
    if filing_type == "manual":
        query["filing_type"] = None
    elif filing_type in ("SBA", "CIS", "RSO", "SWR", "AWR", "RWR"):
        query["filing_type"] = filing_type
    if review in ("Pending", "Approved", "Denied", "Pulled"):
        query["review_status"] = review
    if status in ("Open", "Closed"):
        query["status"] = status
    if verdict == "none":
        query["ruling"] = None
    elif verdict in ("Guilty", "Not Guilty", "Dismissed", "Other"):
        query["ruling.verdict"] = verdict
    if q and q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [
            {"case_number": rx},
            {"title": rx},
            {"defendant": rx},
            {"charges": rx},
            {"presiding_judge": rx},
            {"filed_by_name": rx},
        ]
    docs = await db.cases.find(query, {"_id": 0}).sort([("filing_date", -1), ("created_at", -1)]).to_list(1000)
    return [Case(**d) for d in docs]


@router.post("", response_model=Case, status_code=201)
async def create_case(body: CaseIn, user: User = Depends(require_judge)):
    case = Case(**body.model_dump(), created_by=user.display_name)
    doc = case.model_dump()
    doc["events"] = [event("filed", user.display_name, "Manual case")]
    case = Case(**doc)
    try:
        await db.cases.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail=f"Case number {body.case_number} already exists")
    return case


@router.get("/{case_id}", response_model=Case)
async def get_case(case_id: str, user: User = Depends(current_user)):
    # Judges see everything; submitters see their own; LSPD see all warrants.
    from routers.filings import get_viewable

    return Case(**await get_viewable(case_id, user))


@router.put("/{case_id}", response_model=Case)
async def update_case(case_id: str, body: CaseIn, _: User = Depends(require_judge)):
    await _get(case_id)
    try:
        await db.cases.update_one(
            {"id": case_id},
            {"$set": {**body.model_dump(), "updated_at": datetime.now(timezone.utc)}},
        )
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail=f"Case number {body.case_number} already exists")
    return Case(**await _get(case_id))


@router.put("/{case_id}/ruling", response_model=Case)
async def set_ruling(case_id: str, body: RulingIn, user: User = Depends(require_judge)):
    await _get(case_id)
    ruling = Ruling(**body.model_dump(), recorded_by=user.display_name)
    await db.cases.update_one(
        {"id": case_id},
        {
            "$set": {"ruling": ruling.model_dump(), "status": "Closed", "updated_at": datetime.now(timezone.utc)},
            "$push": {"events": event("ruling", user.display_name, ruling.verdict)},
        },
    )
    return Case(**await _get(case_id))


@router.delete("/{case_id}")
async def delete_case(case_id: str, _: User = Depends(require_judge)):
    await _get(case_id)
    await db.cases.delete_one({"id": case_id})
    return {"ok": True}
