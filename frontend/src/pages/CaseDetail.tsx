import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft, Ban, BadgeCheck, CheckCircle2, Download, ExternalLink, FileText, Gavel, Hourglass, Link2, Loader2, Paperclip, Pencil,
  Trash2, Upload, XCircle,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import CaseFormDialog from "@/components/cases/CaseFormDialog";
import RulingDialog from "@/components/cases/RulingDialog";
import ReviewDialog from "@/components/cases/ReviewDialog";
import { ClaimBar, CommentsPanel, Timeline } from "@/components/cases/CaseActivity";
import { ReviewPill, StatusPill, TypeBadge, VerdictStamp } from "@/components/cases/VerdictStamp";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, apiDelete, apiGet, apiPost, apiUpload } from "@/lib/api";
import { errorMessage, useToday } from "@/lib/auth";
import { ACCEPT_FILES, FILING_BY_CODE, canSeeWarrants, fileAllowed, formatBytes, hasRole, linkLabel, youtubeId } from "@/lib/filings";
import type { Case, Decision, PullIn, User } from "@/lib/types";

const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Field({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div>
      <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm" data-testid={testId}>{value || "—"}</dd>
    </div>
  );
}

function Evidence({ c, canUpload }: { c: Case; canUpload: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (files: File[]) => {
      const form = new FormData();
      files.forEach((f) => form.append("files", f));
      return apiUpload<Case>(`/filings/${c.id}/attachments`, form);
    },
    onSuccess: (updated) => {
      qc.setQueryData(["case", c.id], updated);
      void qc.invalidateQueries({ queryKey: ["filings"] });
      toast.success("Files added");
    },
    onError: (e) => toast.error(errorMessage(e, "Upload failed")),
  });
  const pick = (list: FileList) => {
    const files = Array.from(list);
    const bad = files.filter((f) => !fileAllowed(f));
    if (bad.length) {
      toast.error(`Not allowed: ${bad.map((f) => f.name).join(", ")} — use .docx or images`);
      return;
    }
    upload.mutate(files);
  };
  const images = c.attachments.filter((a) => a.content_type.startsWith("image/"));
  const docs = c.attachments.filter((a) => !a.content_type.startsWith("image/"));
  const fileUrl = (id: string) => `/api/filings/${c.id}/attachments/${id}`;

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-6" data-testid="evidence-panel">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><Paperclip className="h-4 w-4 text-primary" /> Evidence</h2>
        {canUpload && (
          <>
            <Button size="sm" variant="outline" onClick={() => input.current?.click()} disabled={upload.isPending} data-testid="add-files-btn">
              {upload.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Add files
            </Button>
            <input ref={input} type="file" multiple accept={ACCEPT_FILES} className="hidden" data-testid="detail-file-input"
              onChange={(e) => { if (e.target.files?.length) pick(e.target.files); e.target.value = ""; }} />
          </>
        )}
      </div>
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="evidence-images">
          {images.map((a) => (
            <a key={a.id} href={fileUrl(a.id)} target="_blank" rel="noopener noreferrer" className="group overflow-hidden rounded-lg border border-border bg-background" data-testid={`attachment-image-${a.id}`}>
              <img src={fileUrl(a.id)} alt={a.filename} loading="lazy" className="aspect-video w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
              <p className="truncate px-2 py-1.5 text-xs text-muted-foreground">{a.filename}</p>
            </a>
          ))}
        </div>
      )}
      {docs.length > 0 && (
        <ul className="space-y-2" data-testid="evidence-docs">
          {docs.map((a) => (
            <li key={a.id}>
              <a href={fileUrl(a.id)} className="flex items-center gap-3 rounded-lg border border-border bg-background/50 px-3 py-2.5 transition-colors duration-150 hover:border-slate-500" data-testid={`attachment-doc-${a.id}`}>
                <FileText className="h-5 w-5 text-blue-300" />
                <span className="flex-1 truncate text-sm">{a.filename}</span>
                <span className="text-xs text-muted-foreground">{formatBytes(a.size)}</span>
                <Download className="h-4 w-4 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {c.links.length > 0 && (
        <ul className="space-y-2" data-testid="evidence-links">
          {c.links.map((l) => {
            const yt = youtubeId(l);
            return (
              <li key={l}>
                <a href={l} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-lg border border-border bg-background/50 p-2 transition-colors duration-150 hover:border-slate-500" data-testid="evidence-link">
                  {yt ? (
                    <img src={`https://img.youtube.com/vi/${yt}/mqdefault.jpg`} alt="" className="h-12 w-20 rounded object-cover" />
                  ) : (
                    <span className="flex h-12 w-20 items-center justify-center rounded bg-secondary"><Link2 className="h-4 w-4 text-muted-foreground" /></span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[10px] uppercase tracking-wider text-primary">{linkLabel(l)}</span>
                    <span className="block truncate text-sm text-muted-foreground">{l}</span>
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {c.attachments.length === 0 && c.links.length === 0 && (
        <p className="text-sm text-muted-foreground" data-testid="evidence-empty">No files or links attached.</p>
      )}
    </section>
  );
}

function DecisionPanel({ c, user, onDecide }: { c: Case; user: User; onDecide: (d: Decision) => void }) {
  const r = c.review;
  const isJudge = hasRole(user, "judge");
  const lockedByOther = !!c.claim && c.claim.judge_id !== user.id;
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-6" data-testid="decision-panel">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><BadgeCheck className="h-4 w-4 text-primary" /> Judge's decision</h2>
        <ReviewPill c={c} testId="decision-status" />
      </div>
      {r ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm">
            {r.decision === "Approved" ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-red-400" />}
            <span data-testid="decision-by">{r.decision} by {r.reviewed_by} · {fmt(r.reviewed_at)}</span>
          </div>
          <p className="whitespace-pre-wrap rounded-md border border-border bg-background/50 p-3 text-sm leading-relaxed text-slate-300" data-testid="decision-notes">
            {r.notes || "No notes."}
          </p>
          <p className="text-xs text-muted-foreground" data-testid="decision-notify">
            Submitter DM: {r.dm_sent ? "delivered" : "not delivered"}
          </p>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="decision-pending">
          <Hourglass className="h-4 w-4" /> Waiting for a judge to review this filing.
        </p>
      )}
      {isJudge && c.review_status === "Pending" && <ClaimBar c={c} user={user} />}
      {isJudge && !c.execution && (
        <div className="flex gap-2 pt-1">
          <Button className="flex-1 bg-emerald-600 text-white hover:bg-emerald-500" onClick={() => onDecide("Approved")} disabled={lockedByOther} data-testid="approve-btn">
            <CheckCircle2 className="h-4 w-4" /> {r?.decision === "Approved" ? "Re-approve" : "Approve"}
          </Button>
          <Button variant="destructive" className="flex-1" onClick={() => onDecide("Denied")} disabled={lockedByOther} data-testid="deny-btn">
            <XCircle className="h-4 w-4" /> Deny
          </Button>
        </div>
      )}
    </section>
  );
}

function ExecutionPanel({ c, canExecute, isJudge }: { c: Case; canExecute: boolean; isJudge: boolean }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [reason, setReason] = useState("");
  const onUpdated = (updated: Case) => {
    qc.setQueryData(["case", c.id], updated);
    void qc.invalidateQueries({ queryKey: ["filings"] });
    void qc.invalidateQueries({ queryKey: ["cases"] });
  };
  const exec = useMutation({
    mutationFn: () => apiPost<Case>(`/filings/${c.id}/execute`),
    onSuccess: (updated) => {
      onUpdated(updated);
      setConfirm(false);
      if (updated.execution?.dm_sent) toast.success("Warrant executed, submitter notified on Discord");
      else toast.warning("Warrant executed, but the Discord DM couldn't be delivered (DMs closed or bot not in a shared server)");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not mark executed")),
  });
  const pull = useMutation({
    mutationFn: (body: PullIn) => apiPost<Case>(`/filings/${c.id}/pull`, body),
    onSuccess: (updated) => {
      onUpdated(updated);
      setPulling(false);
      setReason("");
      if (updated.pull?.dm_sent) toast.success("Warrant pulled, submitter notified on Discord");
      else toast.warning("Warrant pulled, but the Discord DM couldn't be delivered (DMs closed or bot not in a shared server)");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not pull warrant")),
  });
  const ex = c.execution;
  const pl = c.pull;
  return (
    <section className="space-y-4 rounded-xl border border-blue-400/30 bg-gradient-to-b from-blue-500/[0.07] to-card p-6" data-testid="execution-panel">
      <h2 className="font-heading text-lg font-semibold">Execution</h2>
      {ex ? (
        <div className="space-y-2 text-sm">
          <p className="inline-block -rotate-2 rounded-sm border-[3px] border-double border-blue-400/70 px-3 py-1 font-mono font-bold uppercase tracking-[0.2em] text-blue-300 animate-stamp" data-testid="executed-stamp">
            Executed
          </p>
          <p data-testid="executed-by">By {ex.executed_by} · {fmt(ex.executed_at)}</p>
          <p className="text-xs text-muted-foreground" data-testid="executed-notify">
            Submitter DM: {ex.dm_sent ? "delivered" : "not delivered"} · Log channel: {ex.logged ? "posted" : "not set up"}
          </p>
        </div>
      ) : c.review_status === "Pulled" && pl ? (
        <div className="space-y-2 text-sm">
          <p className="inline-block -rotate-2 rounded-sm border-[3px] border-double border-orange-400/70 px-3 py-1 font-mono font-bold uppercase tracking-[0.2em] text-orange-300 animate-stamp" data-testid="pulled-stamp">
            Pulled
          </p>
          <p data-testid="pulled-by">By {pl.pulled_by} · {fmt(pl.pulled_at)}</p>
          {pl.reason && (
            <p className="whitespace-pre-wrap rounded-md border border-border bg-background/50 p-3 text-slate-300" data-testid="pulled-reason">{pl.reason}</p>
          )}
          <p className="text-xs text-muted-foreground" data-testid="pulled-notify">
            This warrant can no longer be executed. Submitter DM: {pl.dm_sent ? "delivered" : "not delivered"}
          </p>
        </div>
      ) : c.review_status === "Approved" ? (
        <>
          <p className="text-sm text-muted-foreground">
            Approved and active. It doesn't expire. Mark it executed once carried out, or a judge can pull it.
          </p>
          <div className="flex flex-col gap-2">
            {canExecute && (
              <Button className="w-full bg-blue-600 text-white hover:bg-blue-500" onClick={() => setConfirm(true)} data-testid="execute-btn">
                <Gavel className="h-4 w-4" /> Executed
              </Button>
            )}
            {isJudge && (
              <Button variant="outline" className="w-full border-orange-500/40 text-orange-300 hover:bg-orange-500/10" onClick={() => setPulling(true)} data-testid="pull-warrant-btn">
                <Ban className="h-4 w-4" /> Pull warrant
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="execution-locked">
          {c.review_status === "Denied" ? "Denied warrants can't be executed." : "A judge must approve this warrant before it can be executed."}
        </p>
      )}
      <Dialog open={confirm} onOpenChange={(o: boolean) => setConfirm(o)}>
        <DialogContent data-testid="execute-confirm-dialog">
          <DialogHeader>
            <DialogTitle>Mark {c.case_number} as executed?</DialogTitle>
            <DialogDescription>This closes the warrant and DMs {c.filed_by_name || "the submitter"} on Discord. It can't be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" data-testid="execute-cancel-btn" />}>Cancel</DialogClose>
            <Button onClick={() => exec.mutate()} disabled={exec.isPending} className="bg-blue-600 text-white hover:bg-blue-500" data-testid="execute-confirm-btn">
              {exec.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Confirm executed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={pulling} onOpenChange={(o: boolean) => setPulling(o)}>
        <DialogContent data-testid="pull-dialog">
          <DialogHeader>
            <DialogTitle>Pull {c.case_number}?</DialogTitle>
            <DialogDescription>
              The warrant is withdrawn and can no longer be executed. {c.filed_by_name || "The submitter"} gets a Discord DM.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pull-reason">Reason</Label>
            <Textarea id="pull-reason" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this warrant being pulled?" data-testid="pull-reason-input" />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" data-testid="pull-cancel-btn" />}>Cancel</DialogClose>
            <Button onClick={() => pull.mutate({ reason })} disabled={pull.isPending} className="bg-orange-600 text-white hover:bg-orange-500" data-testid="pull-confirm-btn">
              {pull.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Pull warrant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Dossier({ id, user }: { id: string; user: User }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const today = useToday();
  const [editing, setEditing] = useState(false);
  const [ruling, setRuling] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isJudge = hasRole(user, "judge");

  const q = useQuery({ queryKey: ["case", id], queryFn: () => apiGet<Case>(`/cases/${id}`), retry: false });
  const del = useMutation({
    mutationFn: () => apiDelete(`/cases/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cases"] });
      void qc.invalidateQueries({ queryKey: ["filings"] });
      toast.success("Case deleted");
      navigate("/cases");
    },
    onError: (e) => toast.error(errorMessage(e, "Could not delete")),
  });

  const backTo = isJudge ? "/cases" : "/dashboard";
  const back = (
    <Link to={backTo} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground" data-testid="back-link">
      <ArrowLeft className="h-4 w-4" /> {isJudge ? "Case archive" : "Dashboard"}
    </Link>
  );

  if (q.isLoading) return <div className="space-y-4">{back}<p className="text-sm text-muted-foreground">Loading case…</p></div>;
  if (q.isError || !q.data) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    return (
      <div className="space-y-4">
        {back}
        <p className="text-sm text-muted-foreground" data-testid="case-not-found">
          {status === 404 ? "This case doesn't exist." : status === 403 ? "You don't have access to this filing." : "This case is unavailable right now."}
        </p>
      </div>
    );
  }
  const c = q.data;
  const todayStr = today.data?.today ?? "";
  const meta = c.filing_type ? FILING_BY_CODE[c.filing_type] : null;
  const isWarrant = !!meta?.warrant;
  const canUpload = isJudge || c.filed_by_id === user.id;

  return (
    <div className="space-y-6">
      {back}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <TypeBadge type={c.filing_type} testId="case-detail-type" />
            <span className="font-mono text-sm text-primary" data-testid="case-detail-number">{c.case_number}</span>
            <StatusPill status={c.status} testId="case-detail-status" />
            {meta && <span className="text-xs text-muted-foreground">{meta.name}</span>}
          </div>
          <h1 className="max-w-3xl font-heading text-3xl font-semibold tracking-tight sm:text-4xl" data-testid="case-detail-title">{c.title}</h1>
        </div>
        {isJudge && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditing(true)} data-testid="edit-case-btn">
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(true)} className="text-muted-foreground hover:text-destructive" data-testid="delete-case-btn">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </header>

      {c.evidence_requested && c.review_status === "Pending" && (
        <div className="flex items-start gap-3 rounded-lg border border-purple-400/40 bg-purple-500/10 px-4 py-3 text-sm" data-testid="evidence-requested-banner">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
          <span>
            <span className="font-medium text-purple-100">A judge requested more evidence.</span>{" "}
            <span className="text-muted-foreground">
              {c.filed_by_id === user.id ? "Read the request under Court messages, then add files or reply." : "Waiting on the submitter."}
            </span>
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section className="space-y-6 rounded-xl border border-border bg-card p-6">
            <dl className="grid grid-cols-2 gap-5">
              <Field label={meta?.subjectLabel ?? "Defendant"} value={c.defendant} testId="case-detail-defendant" />
              {c.location && <Field label="Location" value={c.location} testId="case-detail-location" />}
              <Field label="Presiding judge" value={c.presiding_judge} testId="case-detail-judge" />
              <Field label="Filed" value={c.filing_date} testId="case-detail-filing-date" />
              <Field label="Filed by" value={c.filed_by_name || c.created_by} testId="case-detail-created-by" />
            </dl>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{meta?.chargesLabel.replace(/ \(comma separated\)/, "") ?? "Charges"}</p>
              <div className="mt-2 flex flex-wrap gap-2" data-testid="case-detail-charges">
                {c.charges.length ? (
                  c.charges.map((ch) => <span key={ch} className="rounded-md border border-border bg-secondary px-2.5 py-1 text-xs">{ch}</span>)
                ) : (
                  <span className="text-sm text-muted-foreground">None listed</span>
                )}
              </div>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{meta?.descriptionLabel ?? "Description"}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300" data-testid="case-detail-description">
                {c.description || "No description provided."}
              </p>
            </div>
          </section>
          {c.filing_type && <Evidence c={c} canUpload={canUpload} />}
          {c.filing_type && <CommentsPanel c={c} user={user} />}
        </div>

        <div className="space-y-6">
          {c.filing_type && <DecisionPanel c={c} user={user} onDecide={setDecision} />}
          {isWarrant && <ExecutionPanel c={c} canExecute={canSeeWarrants(user)} isJudge={isJudge} />}
          {(isJudge || c.ruling) && !isWarrant && (
            <section className="relative overflow-hidden rounded-xl border border-amber-500/30 bg-gradient-to-b from-amber-500/[0.06] to-card p-6" data-testid="ruling-panel">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-heading text-lg font-semibold"><Gavel className="h-4 w-4 text-primary" /> Ruling</h2>
                {isJudge && (
                  <Button size="sm" variant="outline" onClick={() => setRuling(true)} data-testid="record-ruling-btn">
                    {c.ruling ? "Update ruling" : "Record ruling"}
                  </Button>
                )}
              </div>
              {c.ruling ? (
                <div className="mt-6 space-y-5">
                  <VerdictStamp key={c.ruling.verdict + c.updated_at} verdict={c.ruling.verdict} />
                  <dl className="grid grid-cols-2 gap-5">
                    <Field label="Sentence / outcome" value={c.ruling.sentence} testId="ruling-sentence" />
                    <Field label="Ruling date" value={c.ruling.ruling_date} testId="ruling-date" />
                  </dl>
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Judge's notes</p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300" data-testid="ruling-notes">{c.ruling.notes || "—"}</p>
                  </div>
                </div>
              ) : (
                <p className="mt-6 text-sm text-muted-foreground" data-testid="ruling-empty">No ruling recorded yet.</p>
              )}
            </section>
          )}
          <Timeline c={c} />
        </div>
      </div>

      {isJudge && (
        <>
          <CaseFormDialog open={editing} onOpenChange={setEditing} initial={c} defaultJudge={user.display_name} today={todayStr} />
          <RulingDialog c={c} open={ruling} onOpenChange={setRuling} today={todayStr} />
          <ReviewDialog c={c} decision={decision} onOpenChange={(o) => { if (!o) setDecision(null); }} />
          <Dialog open={confirmDelete} onOpenChange={(o: boolean) => setConfirmDelete(o)}>
            <DialogContent data-testid="delete-confirm-dialog">
              <DialogHeader>
                <DialogTitle>Delete {c.case_number}?</DialogTitle>
                <DialogDescription>This permanently removes the case, its decision and ruling from the archive.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="ghost" data-testid="delete-cancel-btn" />}>Cancel</DialogClose>
                <Button variant="destructive" onClick={() => del.mutate()} disabled={del.isPending} data-testid="delete-confirm-btn">
                  Delete case
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}

export default function CaseDetail() {
  const { id = "" } = useParams();
  return <AppShell>{(user) => <Dossier id={id} user={user} />}</AppShell>;
}
