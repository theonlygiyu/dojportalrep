import uuid
from datetime import datetime, timezone
from typing import Annotated, Literal, Optional

from pydantic import AfterValidator, BaseModel, Field, field_validator

CaseStatus = Literal["Open", "Closed"]
Verdict = Literal["Guilty", "Not Guilty", "Dismissed", "Other"]
FilingType = Literal["SBA", "CIS", "RSO", "SWR", "AWR", "RWR"]
ReviewStatus = Literal["N/A", "Pending", "Approved", "Denied", "Pulled"]
Decision = Literal["Approved", "Denied"]

WARRANT_TYPES = {"SWR", "AWR", "RWR"}
FILING_NAMES = {
    "SBA": "Subpoena",
    "CIS": "Civil Suit",
    "RSO": "Restraining Order",
    "SWR": "Search Warrant",
    "AWR": "Arrest Warrant",
    "RWR": "Raid Warrant",
}


def _aware(v: datetime) -> datetime:
    return v if v.tzinfo else v.replace(tzinfo=timezone.utc)


AwareDT = Annotated[datetime, AfterValidator(_aware)]


class Ruling(BaseModel):
    verdict: Verdict
    sentence: str = ""
    ruling_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    notes: str = ""
    recorded_by: str = ""


class RulingIn(BaseModel):
    verdict: Verdict
    sentence: str = ""
    ruling_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    notes: str = ""


class Attachment(BaseModel):
    # storage_path stays in Mongo only; it is never sent to the browser.
    id: str
    filename: str
    content_type: str
    size: int
    uploaded_at: AwareDT


class Review(BaseModel):
    decision: Decision
    notes: str = ""
    reviewed_by: str
    reviewed_at: AwareDT
    dm_sent: bool = False


class ReviewIn(BaseModel):
    decision: Decision
    notes: str = ""


class Pull(BaseModel):
    pulled_by: str
    pulled_at: AwareDT
    reason: str = ""
    dm_sent: bool = False


class PullIn(BaseModel):
    reason: str = Field(default="", max_length=2000)


EventKind = Literal[
    "filed", "claimed", "taken_over", "released", "approved", "re_approved", "denied", "pulled",
    "executed", "evidence_requested", "files_added", "ruling",
]


class CaseEvent(BaseModel):
    at: AwareDT
    kind: EventKind
    actor: str
    detail: str = ""


def event(kind: str, actor: str, detail: str = "") -> dict:
    return CaseEvent(at=datetime.now(timezone.utc), kind=kind, actor=actor, detail=detail).model_dump()  # type: ignore[arg-type]


class Claim(BaseModel):
    judge_id: str
    judge_name: str
    claimed_at: AwareDT


class ClaimIn(BaseModel):
    force: bool = False  # take over another judge's claim


CommentAuthorRole = Literal["judge", "submitter"]


class Comment(BaseModel):
    id: str
    author_id: str
    author_name: str
    author_role: CommentAuthorRole
    body: str
    kind: Literal["comment", "evidence_request"] = "comment"
    created_at: AwareDT


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    request_evidence: bool = False

    @field_validator("body")
    @classmethod
    def strip_body(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v


class ActiveCount(BaseModel):
    count: int


class WorkloadItem(BaseModel):
    id: str
    case_number: str
    filing_type: FilingType
    title: str
    filed_by_name: str
    evidence_requested: bool = False
    created_at: AwareDT
    claimed_at: Optional[AwareDT] = None


class JudgeWorkload(BaseModel):
    judge_id: str
    judge_name: str
    items: list[WorkloadItem]


class Workload(BaseModel):
    judges: list[JudgeWorkload]
    unclaimed: list[WorkloadItem]
    server_time: AwareDT


class Execution(BaseModel):
    executed_by: str
    executed_at: AwareDT
    dm_sent: bool = False
    logged: bool = False


class CaseIn(BaseModel):
    case_number: str = Field(min_length=1, max_length=40)
    title: str = Field(min_length=1, max_length=200)
    defendant: str = Field(min_length=1, max_length=120)
    charges: list[str] = Field(default_factory=list)
    filing_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    status: CaseStatus = "Open"
    presiding_judge: str = Field(min_length=1, max_length=120)
    description: str = ""

    @field_validator("case_number", "title", "defendant", "presiding_judge")
    @classmethod
    def strip_text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v

    @field_validator("charges")
    @classmethod
    def clean_charges(cls, v: list[str]) -> list[str]:
        return [c.strip() for c in v if c.strip()]


class FilingIn(BaseModel):
    filing_type: FilingType
    title: str = Field(min_length=1, max_length=200)
    defendant: str = Field(min_length=1, max_length=120)  # respondent / subject
    charges: list[str] = Field(default_factory=list)
    location: str = Field(default="", max_length=200)
    description: str = Field(min_length=1, max_length=10000)
    links: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("title", "defendant", "description")
    @classmethod
    def strip_text(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("must not be blank")
        return v

    @field_validator("charges")
    @classmethod
    def clean_charges(cls, v: list[str]) -> list[str]:
        return [c.strip() for c in v if c.strip()]

    @field_validator("links")
    @classmethod
    def clean_links(cls, v: list[str]) -> list[str]:
        out = []
        for link in (x.strip() for x in v):
            if not link:
                continue
            if not link.startswith(("http://", "https://")):
                raise ValueError(f"'{link}' is not a valid link (must start with https://)")
            out.append(link)
        return out


class Case(CaseIn):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    ruling: Optional[Ruling] = None
    created_by: str = ""
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    # Filing fields (None/empty for cases a judge entered manually)
    filing_type: Optional[FilingType] = None
    filed_by_id: Optional[str] = None
    filed_by_name: str = ""
    location: str = ""
    links: list[str] = Field(default_factory=list)
    attachments: list[Attachment] = Field(default_factory=list)
    review_status: ReviewStatus = "N/A"
    review: Optional[Review] = None
    execution: Optional[Execution] = None
    pull: Optional[Pull] = None
    claim: Optional[Claim] = None
    comments: list[Comment] = Field(default_factory=list)
    evidence_requested: bool = False
    events: list[CaseEvent] = Field(default_factory=list)

    @field_validator("created_at", "updated_at")
    @classmethod
    def aware(cls, v: datetime) -> datetime:
        return _aware(v)
