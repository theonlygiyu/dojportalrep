import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Ban, CheckCircle2, FilePlus2, FileSearch, Gavel, Hand, Loader2, MessageSquare, RotateCcw, Scale, Send, Unlock, UserCheck, XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/auth";
import type { Case, CaseEvent, ClaimIn, CommentIn, EventKind, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function useCaseMutation<TVars>(c: Case, fn: (v: TVars) => Promise<Case>, success?: (updated: Case) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (updated) => {
      qc.setQueryData(["case", c.id], updated);
      void qc.invalidateQueries({ queryKey: ["filings"] });
      void qc.invalidateQueries({ queryKey: ["cases"] });
      success?.(updated);
    },
    onError: (e) => toast.error(errorMessage(e, "Something went wrong")),
  });
}

/* ---------- Claim bar (judges, pending filings) ---------- */

export function ClaimBar({ c, user }: { c: Case; user: User }) {
  const claim = c.claim;
  const mine = claim?.judge_id === user.id;
  const take = useCaseMutation<ClaimIn>(c, (body) => apiPost<Case>(`/filings/${c.id}/claim`, body), (u) =>
    toast.success(u.claim ? `Claimed ${c.case_number}` : "Claimed"),
  );
  const release = useCaseMutation<void>(c, () => apiDelete<Case>(`/filings/${c.id}/claim`), () => toast.success("Claim released"));

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm",
        mine ? "border-emerald-500/40 bg-emerald-500/10" : claim ? "border-orange-500/40 bg-orange-500/10" : "border-border bg-background/50",
      )}
      data-testid="claim-bar"
    >
      {claim ? <UserCheck className="h-4 w-4 shrink-0" /> : <Hand className="h-4 w-4 shrink-0 text-muted-foreground" />}
      <span className="flex-1" data-testid="claim-status">
        {mine ? "You claimed this filing" : claim ? `Claimed by ${claim.judge_name}` : "Unclaimed: claim it so no other judge reviews it at the same time"}
        {claim && <span className="block text-xs text-muted-foreground">{fmt(claim.claimed_at)}</span>}
      </span>
      {!claim && (
        <Button size="sm" onClick={() => take.mutate({ force: false })} disabled={take.isPending} data-testid="claim-btn">
          {take.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Claim
        </Button>
      )}
      {mine && (
        <Button size="sm" variant="outline" onClick={() => release.mutate()} disabled={release.isPending} data-testid="release-claim-btn">
          <Unlock className="h-3.5 w-3.5" /> Release
        </Button>
      )}
      {claim && !mine && (
        <Button size="sm" variant="outline" onClick={() => take.mutate({ force: true })} disabled={take.isPending} data-testid="take-over-btn">
          Take over
        </Button>
      )}
    </div>
  );
}

/* ---------- Comments / evidence requests ---------- */

export function CommentsPanel({ c, user }: { c: Case; user: User }) {
  const isJudge = user.roles.includes("judge");
  const isSubmitter = c.filed_by_id === user.id;
  const canPost = isJudge || isSubmitter;
  const [body, setBody] = useState("");
  const [requestEvidence, setRequestEvidence] = useState(false);
  const post = useCaseMutation<CommentIn>(c, (v) => apiPost<Case>(`/filings/${c.id}/comments`, v), () => {
    toast.success(requestEvidence ? "Evidence requested, submitter notified" : "Message posted");
    setBody("");
    setRequestEvidence(false);
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim()) post.mutate({ body, request_evidence: requestEvidence });
  };

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-6" data-testid="comments-panel">
      <h2 className="flex items-center gap-2 font-heading text-lg font-semibold">
        <MessageSquare className="h-4 w-4 text-primary" /> Court messages
        {c.comments.length > 0 && <span className="font-mono text-xs text-muted-foreground">({c.comments.length})</span>}
      </h2>
      {c.comments.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="comments-empty">
          No messages yet. Judges can ask questions or request more evidence here.
        </p>
      ) : (
        <ul className="space-y-3" data-testid="comments-list">
          {c.comments.map((m) => {
            const judge = m.author_role === "judge";
            return (
              <li
                key={m.id}
                className={cn(
                  "rounded-lg border p-3",
                  m.kind === "evidence_request" ? "border-purple-400/40 bg-purple-500/10" : judge ? "border-amber-500/25 bg-amber-500/[0.05]" : "border-border bg-background/50",
                  !judge && "ml-6",
                )}
                data-testid={`comment-${m.id}`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-foreground">{m.author_name}</span>
                  <span className={cn("rounded px-1.5 py-0.5 font-mono uppercase tracking-wider", judge ? "bg-amber-500/15 text-amber-200" : "bg-secondary text-muted-foreground")}>
                    {judge ? "Judge" : "Submitter"}
                  </span>
                  {m.kind === "evidence_request" && (
                    <span className="rounded bg-purple-500/20 px-1.5 py-0.5 font-mono uppercase tracking-wider text-purple-200" data-testid="comment-evidence-tag">
                      Evidence request
                    </span>
                  )}
                  <span className="ml-auto text-muted-foreground">{fmt(m.created_at)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300" data-testid="comment-body">{m.body}</p>
              </li>
            );
          })}
        </ul>
      )}
      {canPost ? (
        <form onSubmit={submit} className="space-y-3" data-testid="comment-form">
          <Textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={isJudge && !isSubmitter ? "Message the submitter…" : "Reply to the court…"}
            data-testid="comment-input"
          />
          <div className="flex flex-wrap items-center gap-3">
            {isJudge && !isSubmitter && (
              <Label className="flex cursor-pointer items-center gap-2 text-sm font-normal text-muted-foreground">
                <Checkbox checked={requestEvidence} onCheckedChange={(v: boolean) => setRequestEvidence(v)} data-testid="request-evidence-checkbox" />
                Request more evidence
              </Label>
            )}
            <Button type="submit" size="sm" className="ml-auto" disabled={post.isPending || !body.trim()} data-testid="comment-submit-btn">
              {post.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {requestEvidence ? "Request evidence" : "Send"}
            </Button>
          </div>
          {isSubmitter && <p className="text-xs text-muted-foreground">To add evidence, use "Add files" in the Evidence section above.</p>}
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">Only judges and the submitter can post here.</p>
      )}
    </section>
  );
}

/* ---------- Timeline ---------- */

const EVENT_META: Record<EventKind, { label: string; Icon: typeof Gavel; cls: string }> = {
  filed: { label: "Filed", Icon: FilePlus2, cls: "text-amber-300 border-amber-500/40" },
  claimed: { label: "Claimed", Icon: Hand, cls: "text-slate-200 border-slate-400/40" },
  taken_over: { label: "Taken over", Icon: Hand, cls: "text-orange-300 border-orange-500/40" },
  released: { label: "Claim released", Icon: Unlock, cls: "text-slate-300 border-slate-400/40" },
  approved: { label: "Approved", Icon: CheckCircle2, cls: "text-emerald-300 border-emerald-500/40" },
  re_approved: { label: "Re-approved", Icon: RotateCcw, cls: "text-emerald-300 border-emerald-500/40" },
  denied: { label: "Denied", Icon: XCircle, cls: "text-red-300 border-red-500/40" },
  pulled: { label: "Pulled", Icon: Ban, cls: "text-orange-300 border-orange-500/40" },
  executed: { label: "Executed", Icon: Gavel, cls: "text-blue-300 border-blue-400/40" },
  evidence_requested: { label: "Evidence requested", Icon: FileSearch, cls: "text-purple-300 border-purple-400/40" },
  files_added: { label: "Files added", Icon: FilePlus2, cls: "text-slate-200 border-slate-400/40" },
  ruling: { label: "Ruling recorded", Icon: Scale, cls: "text-amber-300 border-amber-500/40" },
};

export function Timeline({ c }: { c: Case }) {
  // Older cases have no event log; show their creation at least.
  const events: CaseEvent[] = c.events.length
    ? c.events
    : [{ at: c.created_at, kind: "filed", actor: c.filed_by_name || c.created_by || "Unknown", detail: "" }];
  return (
    <section className="rounded-xl border border-border bg-card p-6" data-testid="timeline-panel">
      <h2 className="font-heading text-lg font-semibold">Timeline</h2>
      <ol className="relative mt-5 space-y-5 border-l border-border pl-6">
        {events.map((e, i) => {
          const m = EVENT_META[e.kind];
          return (
            <li key={`${e.at}-${i}`} className="relative" data-testid={`timeline-event-${e.kind}`}>
              <span className={cn("absolute -left-[37px] flex h-6 w-6 items-center justify-center rounded-full border bg-card", m.cls)}>
                <m.Icon className="h-3 w-3" />
              </span>
              <p className="text-sm">
                <span className="font-medium">{m.label}</span>
                <span className="text-muted-foreground"> by {e.actor}</span>
              </p>
              <p className="font-mono text-[11px] text-muted-foreground">{fmt(e.at)}</p>
              {e.detail && <p className="mt-1 line-clamp-2 text-xs text-slate-400">{e.detail}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
