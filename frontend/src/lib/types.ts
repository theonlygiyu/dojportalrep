// Hand-written mirrors of backend/models/*.py — keep in sync.
export type Role = "judge" | "lscso" | "civilian";
export type CaseStatus = "Open" | "Closed";
export type Verdict = "Guilty" | "Not Guilty" | "Dismissed" | "Other";
export type FilingType = "SBA" | "CIS" | "RSO" | "SWR" | "AWR" | "RWR";
export type ReviewStatus = "N/A" | "Pending" | "Approved" | "Denied" | "Pulled";
export type Decision = "Approved" | "Denied";

export interface User {
  id: string;
  discord_id: string;
  discord_username: string;
  display_name: string;
  avatar_url: string | null;
  role: Role;
  roles: Role[];
}

export interface AuthUrlResponse {
  auth_url: string;
  state: string;
  redirect_uri: string;
}

export interface AuthResult {
  ok: boolean;
  user: User;
}

export interface ConfigStatus {
  configured: boolean;
  missing: string[];
  bot_invite_url: string | null;
}

export interface Ruling {
  verdict: Verdict;
  sentence: string;
  ruling_date: string;
  notes: string;
  recorded_by: string;
}

export interface RulingIn {
  verdict: Verdict;
  sentence: string;
  ruling_date: string;
  notes: string;
}

export interface CaseIn {
  case_number: string;
  title: string;
  defendant: string;
  charges: string[];
  filing_date: string;
  status: CaseStatus;
  presiding_judge: string;
  description: string;
}

export interface Attachment {
  id: string;
  filename: string;
  content_type: string;
  size: number;
  uploaded_at: string;
}

export interface Review {
  decision: Decision;
  notes: string;
  reviewed_by: string;
  reviewed_at: string;
  dm_sent: boolean;
}

export interface ReviewIn {
  decision: Decision;
  notes: string;
}

export interface Execution {
  executed_by: string;
  executed_at: string;
  dm_sent: boolean;
  logged: boolean;
}

export interface Pull {
  pulled_by: string;
  pulled_at: string;
  reason: string;
  dm_sent: boolean;
}

export interface PullIn {
  reason: string;
}

export type EventKind =
  | "filed" | "claimed" | "taken_over" | "released" | "approved" | "re_approved" | "denied" | "pulled"
  | "executed" | "evidence_requested" | "files_added" | "ruling";

export interface CaseEvent {
  at: string;
  kind: EventKind;
  actor: string;
  detail: string;
}

export interface Claim {
  judge_id: string;
  judge_name: string;
  claimed_at: string;
}

export interface ClaimIn {
  force: boolean;
}

export interface Comment {
  id: string;
  author_id: string;
  author_name: string;
  author_role: "judge" | "submitter";
  body: string;
  kind: "comment" | "evidence_request";
  created_at: string;
}

export interface CommentIn {
  body: string;
  request_evidence: boolean;
}

export interface ActiveCount {
  count: number;
}

export interface WorkloadItem {
  id: string;
  case_number: string;
  filing_type: FilingType;
  title: string;
  filed_by_name: string;
  evidence_requested: boolean;
  created_at: string;
  claimed_at: string | null;
}

export interface JudgeWorkload {
  judge_id: string;
  judge_name: string;
  items: WorkloadItem[];
}

export interface Workload {
  judges: JudgeWorkload[];
  unclaimed: WorkloadItem[];
  server_time: string;
}

export interface FilingIn {
  filing_type: FilingType;
  title: string;
  defendant: string;
  charges: string[];
  location: string;
  description: string;
  links: string[];
}

export interface Case extends CaseIn {
  id: string;
  ruling: Ruling | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  filing_type: FilingType | null;
  filed_by_id: string | null;
  filed_by_name: string;
  location: string;
  links: string[];
  attachments: Attachment[];
  review_status: ReviewStatus;
  review: Review | null;
  execution: Execution | null;
  pull: Pull | null;
  claim: Claim | null;
  comments: Comment[];
  evidence_requested: boolean;
  events: CaseEvent[];
}

export interface Today {
  today: string;
}
