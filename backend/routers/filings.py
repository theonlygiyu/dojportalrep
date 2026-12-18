import uuid
from urllib.parse import quote
from datetime import datetime, timezone
from pathlib import PurePath
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from pymongo import ReturnDocument

from lib import discord, storage
from lib.auth import current_user
from lib.db import db
from models.case import (
    FILING_NAMES, WARRANT_TYPES, ActiveCount, JudgeWorkload, Workload, WorkloadItem, Case, Claim, ClaimIn, Comment, CommentIn, Execution, FilingIn, Pull, PullIn,
    Review, ReviewIn, event,
)
from models.user import User

router = APIRouter(prefix="/filings", tags=["filings"])

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_FILES = 15
# Content type is decided by extension only (never the client's claim). SVG is excluded: it can carry script.
IMAGE_TYPES = {
    "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp",
    "bmp": "image/bmp", "heic": "image/heic", "heif": "image/heif", "tif": "image/tiff", "tiff": "image/tiff",
    "avif": "image/avif",
}
# Raster types browsers can show inline safely; everything else downloads.
INLINE_SAFE = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp", "image/avif"}
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def can_view(user: User, doc: dict) -> bool:
    if "judge" in user.roles:
        return True
    if doc.get("filed_by_id") == user.id:
        return True
    return "lscso" in user.roles and doc.get("filing_type") in WARRANT_TYPES


async def get_viewable(case_id: str, user: User) -> dict:
    doc = await db.cases.find_one({"id": case_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Filing not found")
    if not can_view(user, doc):
        raise HTTPException(status_code=403, detail="You don't have access to this filing")
    return doc


async def next_case_number(filing_type: str) -> str:
    now = datetime.now(timezone.utc)
    prefix = f"{filing_type}-{now.strftime('%m/%d/%Y')}"
    counter = await db.counters.find_one_and_update(
        {"_id": prefix}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER
    )
    return f"{prefix}-{counter['seq']}"


@router.post("", response_model=Case, status_code=201)
async def create_filing(body: FilingIn, request: Request, user: User = Depends(current_user)):
    if body.filing_type in WARRANT_TYPES and "lscso" not in user.roles:
        raise HTTPException(status_code=403, detail="Only LSPD members can request warrants")
    case = Case(
        case_number=await next_case_number(body.filing_type),
        title=body.title,
        defendant=body.defendant,
        charges=body.charges,
        filing_date=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        presiding_judge="Unassigned",
        description=body.description,
        filing_type=body.filing_type,
        filed_by_id=user.id,
        filed_by_name=user.display_name,
        created_by=user.display_name,
        location=body.location.strip(),
        links=body.links,
        review_status="Pending",
    )
    doc = case.model_dump()
    doc["events"] = [event("filed", user.display_name, FILING_NAMES[body.filing_type])]
    await db.cases.insert_one(doc)
    case = Case(**doc)
    await discord.log_to_channel(
        f"📥 **New {FILING_NAMES[body.filing_type].lower()}** — `{case.case_number}` | Subject: **{case.defendant}** | "
        f"Filed by {user.display_name}{_link(request, case.id)}"
    )
    return case


@router.get("/mine", response_model=list[Case])
async def my_filings(user: User = Depends(current_user)):
    docs = await db.cases.find({"filed_by_id": user.id}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Case(**d) for d in docs]


@router.get("/warrants", response_model=list[Case])
async def all_warrants(review: Optional[str] = None, user: User = Depends(current_user)):
    if "lscso" not in user.roles and "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only LSPD members and judges can view warrants")
    query: dict = {"filing_type": {"$in": sorted(WARRANT_TYPES)}}
    if review in ("Pending", "Approved", "Denied", "Pulled"):
        query["review_status"] = review
    docs = await db.cases.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return [Case(**d) for d in docs]


@router.get("/warrants/active-count", response_model=ActiveCount)
async def active_warrant_count(user: User = Depends(current_user)):
    """Approved warrants that are not yet executed (pulled ones are excluded by status)."""
    if "lscso" not in user.roles and "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only LSPD members and judges can view warrants")
    n = await db.cases.count_documents(
        {"filing_type": {"$in": sorted(WARRANT_TYPES)}, "review_status": "Approved", "execution": None}
    )
    return ActiveCount(count=n)


@router.get("/workload", response_model=Workload)
async def workload(user: User = Depends(current_user)):
    """Pending filings grouped by claiming judge (oldest first), plus unclaimed ones."""
    if "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only judges can view the workload")
    docs = await db.cases.find({"review_status": "Pending"}, {"_id": 0}).sort("created_at", 1).to_list(2000)
    groups: dict[str, JudgeWorkload] = {}
    unclaimed: list[WorkloadItem] = []
    for d in docs:
        claim = d.get("claim")
        item = WorkloadItem(
            id=d["id"],
            case_number=d["case_number"],
            filing_type=d["filing_type"],
            title=d["title"],
            filed_by_name=d.get("filed_by_name", ""),
            evidence_requested=d.get("evidence_requested", False),
            created_at=d["created_at"],
            claimed_at=claim["claimed_at"] if claim else None,
        )
        if claim:
            g = groups.setdefault(claim["judge_id"], JudgeWorkload(judge_id=claim["judge_id"], judge_name=claim["judge_name"], items=[]))
            g.items.append(item)
        else:
            unclaimed.append(item)
    judges = sorted(groups.values(), key=lambda g: (-len(g.items), g.judge_name.lower()))
    return Workload(judges=judges, unclaimed=unclaimed, server_time=datetime.now(timezone.utc))


def _classify(file: UploadFile) -> tuple[str, str]:
    name = PurePath(file.filename or "file").name
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext == "docx":
        return ext, DOCX_MIME
    if ext in IMAGE_TYPES:
        return ext, IMAGE_TYPES[ext]
    raise HTTPException(status_code=415, detail=f"'{name}' isn't allowed. Upload .docx files or images (png, jpg, gif, webp, bmp, heic, tiff, avif).")


def _safe_filename(name: str) -> str:
    # Strip quotes, control chars (CR/LF header injection) and path separators.
    cleaned = "".join(ch for ch in name if ch.isprintable() and ch not in '"\\/')
    return cleaned.strip() or "file"


@router.post("/{case_id}/attachments", response_model=Case)
async def upload_attachments(case_id: str, files: list[UploadFile] = File(...), user: User = Depends(current_user)):
    doc = await get_viewable(case_id, user)
    if doc.get("filed_by_id") != user.id and "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only the submitter or a judge can add files")
    existing = [a for a in doc.get("attachments", []) if not a.get("is_deleted")]
    if len(existing) + len(files) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"A filing can have at most {MAX_FILES} files")
    new = []
    for f in files:
        ext, ctype = _classify(f)
        data = await f.read()
        if len(data) > MAX_FILE_BYTES:
            raise HTTPException(status_code=413, detail=f"'{f.filename}' is larger than 10 MB")
        if not data:
            raise HTTPException(status_code=400, detail=f"'{f.filename}' is empty")
        path = f"{storage.APP_NAME}/filings/{case_id}/{uuid.uuid4()}.{ext}"
        try:
            result = await storage.put_object(path, data, ctype)
        except Exception:
            raise HTTPException(status_code=502, detail="File storage is unavailable right now. Please try again.")
        new.append(
            {
                "id": str(uuid.uuid4()),
                "filename": _safe_filename(PurePath(f.filename or "file").name),
                "content_type": ctype,
                "size": len(data),
                "storage_path": result["path"],
                "uploaded_at": datetime.now(timezone.utc),
                "is_deleted": False,
            }
        )
    fields: dict = {"updated_at": datetime.now(timezone.utc)}
    if doc.get("filed_by_id") == user.id:
        fields["evidence_requested"] = False
    n = len(new)
    await db.cases.update_one(
        {"id": case_id},
        {
            "$push": {"attachments": {"$each": new}, "events": event("files_added", user.display_name, f"{n} file{'s' if n != 1 else ''}")},
            "$set": fields,
        },
    )
    return Case(**await get_viewable(case_id, user))


@router.get("/{case_id}/attachments/{att_id}")
async def download_attachment(case_id: str, att_id: str, user: User = Depends(current_user)):
    doc = await get_viewable(case_id, user)
    att = next((a for a in doc.get("attachments", []) if a["id"] == att_id and not a.get("is_deleted")), None)
    if not att:
        raise HTTPException(status_code=404, detail="File not found")
    try:
        data, _ = await storage.get_object(att["storage_path"])
    except Exception:
        raise HTTPException(status_code=502, detail="File storage is unavailable right now.")
    ctype = att["content_type"]
    inline = ctype in INLINE_SAFE
    if not inline and ctype.startswith("image/") and ctype not in IMAGE_TYPES.values():
        ctype = "application/octet-stream"  # legacy/unknown types (e.g. old SVGs) never render
    safe = _safe_filename(att["filename"])
    ascii_name = safe.encode("ascii", "ignore").decode() or "file"
    return Response(
        content=data,
        media_type=ctype,
        headers={
            "Content-Disposition": f'{"inline" if inline else "attachment"}; filename="{ascii_name}"; filename*=UTF-8\'\'{quote(safe)}',
            "Cache-Control": "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
            # Even if a file were rendered as a document, it gets no script and no same-origin access.
            "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        },
    )


def _link(request: Request, case_id: str) -> str:
    origin = request.headers.get("origin") or ""
    return f"\n{origin}/cases/{case_id}" if origin.startswith("https://") else ""


async def _dm_filer(doc: dict, content: str) -> bool:
    """Best effort: DMs may be closed or the bot may share no server with the submitter."""
    filer = await db.users.find_one({"id": doc.get("filed_by_id")}, {"_id": 0, "discord_id": 1})
    return bool(filer) and await discord.send_dm(filer["discord_id"], content)


@router.put("/{case_id}/review", response_model=Case)
async def review_filing(case_id: str, body: ReviewIn, request: Request, user: User = Depends(current_user)):
    if "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only judges can approve or deny filings")
    doc = await get_viewable(case_id, user)
    if not doc.get("filing_type"):
        raise HTTPException(status_code=400, detail="Only submitted filings can be reviewed")
    if doc.get("execution"):
        raise HTTPException(status_code=400, detail="This warrant was already executed")
    claim = doc.get("claim")
    if claim and claim["judge_id"] != user.id:
        raise HTTPException(status_code=409, detail=f"Claimed by {claim['judge_name']}. Take it over first to review it.")
    previous = doc.get("review_status")
    review = Review(decision=body.decision, notes=body.notes.strip(), reviewed_by=user.display_name, reviewed_at=datetime.now(timezone.utc))
    update = {
        "review_status": body.decision,
        "review": review.model_dump(),
        "pull": None,  # a fresh decision supersedes an earlier pull
        "claim": None,  # deciding releases the claim
        "updated_at": datetime.now(timezone.utc),
    }
    if doc.get("presiding_judge") in (None, "", "Unassigned"):
        update["presiding_judge"] = user.display_name
    if body.decision == "Denied":
        update["status"] = "Closed"
    elif doc.get("filing_type") in WARRANT_TYPES or not doc.get("ruling"):
        update["status"] = "Open"
    if body.decision == "Denied":
        ev = "denied"
    else:
        ev = "re_approved" if previous in ("Approved", "Denied", "Pulled") else "approved"
    await db.cases.update_one({"id": case_id}, {"$set": update, "$push": {"events": event(ev, user.display_name, review.notes)}})

    kind = FILING_NAMES[doc["filing_type"]]
    link = _link(request, case_id)
    notes = f"\n> {review.notes}" if review.notes else ""
    icon = "✅" if body.decision == "Approved" else "❌"
    dm_sent = await _dm_filer(
        doc,
        f"{icon} **{kind} {body.decision.lower()}** — `{doc['case_number']}`\n"
        f"Your {kind.lower()} regarding **{doc['defendant']}** was {body.decision.lower()} by {user.display_name}.{notes}{link}",
    )
    await discord.log_to_channel(
        f"{icon} **{kind} {body.decision.lower()}** — `{doc['case_number']}` | Subject: **{doc['defendant']}** | "
        f"Filed by {doc.get('filed_by_name', 'unknown')} | Judge: {user.display_name}{notes}{link}"
    )
    await db.cases.update_one({"id": case_id}, {"$set": {"review.dm_sent": dm_sent}})
    return Case(**await get_viewable(case_id, user))


@router.post("/{case_id}/pull", response_model=Case)
async def pull_warrant(case_id: str, body: PullIn, request: Request, user: User = Depends(current_user)):
    """A judge withdraws an approved warrant before it is executed. Warrants never expire on their own."""
    if "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only judges can pull warrants")
    doc = await get_viewable(case_id, user)
    if doc.get("filing_type") not in WARRANT_TYPES:
        raise HTTPException(status_code=400, detail="Only warrants can be pulled")
    if doc.get("execution"):
        raise HTTPException(status_code=400, detail="This warrant was already executed")
    if doc.get("review_status") != "Approved":
        raise HTTPException(status_code=400, detail="Only approved warrants can be pulled")

    now = datetime.now(timezone.utc)
    pull = Pull(pulled_by=user.display_name, pulled_at=now, reason=body.reason.strip())
    res = await db.cases.update_one(
        {"id": case_id, "review_status": "Approved", "execution": None},
        {
            "$set": {"review_status": "Pulled", "pull": pull.model_dump(), "status": "Closed", "updated_at": now},
            "$push": {"events": event("pulled", user.display_name, pull.reason)},
        },
    )
    if res.modified_count != 1:
        raise HTTPException(status_code=409, detail="This warrant changed in the meantime. Refresh and try again.")

    kind = FILING_NAMES[doc["filing_type"]]
    link = _link(request, case_id)
    reason = f"\n> {pull.reason}" if pull.reason else ""
    dm_sent = await _dm_filer(
        doc,
        f"⛔ **{kind} pulled** — `{doc['case_number']}`\n"
        f"Your {kind.lower()} against **{doc['defendant']}** was pulled by {user.display_name} and can no longer be executed.{reason}{link}",
    )
    await discord.log_to_channel(
        f"⛔ **{kind} pulled** — `{doc['case_number']}` | Subject: **{doc['defendant']}** | "
        f"Requested by {doc.get('filed_by_name', 'unknown')} | Pulled by {user.display_name}{reason}{link}"
    )
    await db.cases.update_one({"id": case_id}, {"$set": {"pull.dm_sent": dm_sent}})
    return Case(**await get_viewable(case_id, user))


@router.post("/{case_id}/execute", response_model=Case)
async def execute_warrant(case_id: str, request: Request, user: User = Depends(current_user)):
    if "lscso" not in user.roles and "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only LSPD members and judges can execute warrants")
    doc = await get_viewable(case_id, user)
    if doc.get("filing_type") not in WARRANT_TYPES:
        raise HTTPException(status_code=400, detail="Only warrants can be executed")
    if doc.get("execution"):
        raise HTTPException(status_code=409, detail="This warrant was already marked executed")
    if doc.get("review_status") == "Pulled":
        raise HTTPException(status_code=400, detail="This warrant was pulled by a judge and can't be executed")
    if doc.get("review_status") != "Approved":
        raise HTTPException(status_code=400, detail="A judge must approve this warrant before it can be executed")

    now = datetime.now(timezone.utc)
    claimed = await db.cases.update_one(
        {"id": case_id, "execution": None, "review_status": "Approved"},
        {
            "$set": {"execution": Execution(executed_by=user.display_name, executed_at=now).model_dump(), "status": "Closed", "updated_at": now},
            "$push": {"events": event("executed", user.display_name)},
        },
    )
    if claimed.modified_count != 1:
        raise HTTPException(status_code=409, detail="This warrant was already executed or pulled")

    kind = FILING_NAMES[doc["filing_type"]]
    link = _link(request, case_id)
    dm_sent = await _dm_filer(
        doc,
        f"🔨 **{kind} executed** — `{doc['case_number']}`\n"
        f"Your {kind.lower()} against **{doc['defendant']}** was marked executed by {user.display_name} "
        f"on {now.strftime('%m/%d/%Y %H:%M')} UTC.{link}",
    )
    logged = await discord.log_to_channel(
        f"🔨 **{kind} executed** — `{doc['case_number']}` | Subject: **{doc['defendant']}** | "
        f"Requested by {doc.get('filed_by_name', 'unknown')} | Executed by {user.display_name}{link}"
    )
    await db.cases.update_one({"id": case_id}, {"$set": {"execution.dm_sent": dm_sent, "execution.logged": logged}})
    return Case(**await get_viewable(case_id, user))


@router.post("/{case_id}/claim", response_model=Case)
async def claim_filing(case_id: str, body: ClaimIn, user: User = Depends(current_user)):
    """A judge claims a pending filing so no one else reviews it at the same time."""
    if "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only judges can claim filings")
    doc = await get_viewable(case_id, user)
    if doc.get("review_status") != "Pending":
        raise HTTPException(status_code=400, detail="Only pending filings can be claimed")
    current = doc.get("claim")
    if current and current["judge_id"] == user.id:
        return Case(**doc)
    if current and not body.force:
        raise HTTPException(status_code=409, detail=f"Already claimed by {current['judge_name']}")
    claim = Claim(judge_id=user.id, judge_name=user.display_name, claimed_at=datetime.now(timezone.utc))
    # Guard against a race: only overwrite the claim we just looked at.
    res = await db.cases.update_one(
        {"id": case_id, "claim": current, "review_status": "Pending"},
        {
            "$set": {"claim": claim.model_dump()},
            "$push": {"events": event("taken_over" if current else "claimed", user.display_name, f"from {current['judge_name']}" if current else "")},
        },
    )
    if res.modified_count != 1:
        raise HTTPException(status_code=409, detail="Someone else claimed it just now. Refresh and try again.")
    return Case(**await get_viewable(case_id, user))


@router.delete("/{case_id}/claim", response_model=Case)
async def release_claim(case_id: str, user: User = Depends(current_user)):
    if "judge" not in user.roles:
        raise HTTPException(status_code=403, detail="Only judges can release claims")
    doc = await get_viewable(case_id, user)
    current = doc.get("claim")
    if not current:
        return Case(**doc)
    if current["judge_id"] != user.id:
        raise HTTPException(status_code=403, detail=f"Only {current['judge_name']} can release this claim")
    await db.cases.update_one(
        {"id": case_id}, {"$set": {"claim": None}, "$push": {"events": event("released", user.display_name)}}
    )
    return Case(**await get_viewable(case_id, user))


@router.post("/{case_id}/comments", response_model=Case)
async def add_comment(case_id: str, body: CommentIn, request: Request, user: User = Depends(current_user)):
    doc = await get_viewable(case_id, user)
    if not doc.get("filing_type"):
        raise HTTPException(status_code=400, detail="Comments are only available on submitted filings")
    is_judge = "judge" in user.roles
    is_submitter = doc.get("filed_by_id") == user.id
    if not is_judge and not is_submitter:
        raise HTTPException(status_code=403, detail="Only judges and the submitter can comment")
    if body.request_evidence and not is_judge:
        raise HTTPException(status_code=403, detail="Only judges can request evidence")
    role = "judge" if is_judge and not is_submitter else ("submitter" if is_submitter else "judge")
    comment = Comment(
        id=str(uuid.uuid4()),
        author_id=user.id,
        author_name=user.display_name,
        author_role=role,  # type: ignore[arg-type]
        body=body.body,
        kind="evidence_request" if body.request_evidence else "comment",
        created_at=datetime.now(timezone.utc),
    )
    update: dict = {"$push": {"comments": comment.model_dump()}, "$set": {"updated_at": datetime.now(timezone.utc)}}
    if body.request_evidence:
        update["$set"]["evidence_requested"] = True
        update["$push"]["events"] = event("evidence_requested", user.display_name, body.body)
    elif role == "submitter":
        update["$set"]["evidence_requested"] = False
    await db.cases.update_one({"id": case_id}, update)

    kind = FILING_NAMES[doc["filing_type"]]
    link = _link(request, case_id)
    quote = f"\n> {body.body[:500]}"
    if role == "judge":
        title = "📎 **More evidence requested**" if body.request_evidence else "💬 **New message from the court**"
        await _dm_filer(doc, f"{title} — `{doc['case_number']}`\n{user.display_name} on your {kind.lower()}:{quote}{link}")
    else:
        # Tell the judge handling it: the claimant, else the latest judge who commented.
        judge_id = (doc.get("claim") or {}).get("judge_id")
        if not judge_id:
            judge_id = next((c["author_id"] for c in reversed(doc.get("comments", [])) if c["author_role"] == "judge"), None)
        if judge_id:
            judge = await db.users.find_one({"id": judge_id}, {"_id": 0, "discord_id": 1})
            if judge:
                await discord.send_dm(
                    judge["discord_id"],
                    f"💬 **Submitter replied** — `{doc['case_number']}`\n{user.display_name}:{quote}{link}",
                )
    return Case(**await get_viewable(case_id, user))
