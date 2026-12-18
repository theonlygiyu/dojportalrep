import { cn } from "@/lib/utils";
import { FILING_BY_CODE } from "@/lib/filings";
import type { Case, CaseStatus, FilingType, ReviewStatus, Verdict } from "@/lib/types";

const VERDICT_CLS: Record<Verdict, string> = {
  Guilty: "border-red-500/70 text-red-400",
  "Not Guilty": "border-emerald-500/70 text-emerald-400",
  Dismissed: "border-slate-400/70 text-slate-300",
  Other: "border-amber-500/70 text-amber-400",
};

export function VerdictStamp({ verdict, className }: { verdict: Verdict; className?: string }) {
  return (
    <span
      data-testid="verdict-stamp"
      className={cn(
        "animate-stamp inline-block rounded-sm border-[3px] border-double px-4 py-1.5 font-mono text-lg font-bold uppercase tracking-[0.25em]",
        VERDICT_CLS[verdict],
        className,
      )}
    >
      {verdict}
    </span>
  );
}

export function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  if (!verdict) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider", VERDICT_CLS[verdict])}>
      {verdict}
    </span>
  );
}

export function StatusPill({ status, testId }: { status: CaseStatus; testId?: string }) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        status === "Open" ? "bg-amber-500/15 text-amber-300" : "bg-slate-500/20 text-slate-300",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", status === "Open" ? "bg-amber-400" : "bg-slate-400")} />
      {status}
    </span>
  );
}

const REVIEW_CLS: Record<ReviewStatus, string> = {
  "N/A": "bg-slate-500/15 text-slate-300",
  Pending: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  Approved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  Denied: "bg-red-500/15 text-red-300 border-red-500/30",
  Pulled: "bg-orange-500/15 text-orange-300 border-orange-500/30",
};

/** Combined decision state for a filing: Pending / Approved / Denied / Pulled / Executed. */
export function ReviewPill({ c, testId }: { c: Pick<Case, "review_status" | "execution" | "filing_type"> & Partial<Pick<Case, "evidence_requested">>; testId?: string }) {
  if (!c.filing_type) return <span className="text-xs text-muted-foreground" data-testid={testId}>Manual</span>;
  if (c.execution)
    return (
      <span data-testid={testId} className="rounded-md border border-blue-400/40 bg-blue-500/15 px-2 py-0.5 text-xs font-medium text-blue-200">
        Executed
      </span>
    );
  if (c.review_status === "Pending" && c.evidence_requested)
    return (
      <span data-testid={testId} className="rounded-md border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 text-xs font-medium text-purple-200">
        Evidence requested
      </span>
    );
  return (
    <span data-testid={testId} className={cn("rounded-md border px-2 py-0.5 text-xs font-medium", REVIEW_CLS[c.review_status])}>
      {c.review_status}
    </span>
  );
}

export function TypeBadge({ type, testId }: { type: FilingType | null; testId?: string }) {
  if (!type) return null;
  const meta = FILING_BY_CODE[type];
  return (
    <span
      data-testid={testId}
      title={meta.name}
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider",
        meta.warrant ? "border-blue-400/40 bg-blue-500/10 text-blue-200" : "border-amber-500/40 bg-amber-500/10 text-amber-200",
      )}
    >
      <meta.Icon className="h-3 w-3" />
      {type}
    </span>
  );
}
