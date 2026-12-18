import { useDeferredValue, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import AppShell from "@/components/AppShell";
import CaseFormDialog from "@/components/cases/CaseFormDialog";
import { ReviewPill, StatusPill, TypeBadge, VerdictPill } from "@/components/cases/VerdictStamp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import { useToday } from "@/lib/auth";
import type { Case, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUSES = ["all", "Open", "Closed"] as const;
const TYPE_LABELS: Record<string, string> = {
  all: "All types",
  SBA: "SBA · Subpoena",
  CIS: "CIS · Civil Suit",
  RSO: "RSO · Restraining Order",
  SWR: "SWR · Search Warrant",
  AWR: "AWR · Arrest Warrant",
  RWR: "RWR · Raid Warrant",
  manual: "Manual cases",
};
const REVIEW_LABELS: Record<string, string> = { all: "Any decision", Pending: "Pending", Approved: "Approved", Denied: "Denied", Pulled: "Pulled" };
const VERDICT_LABELS: Record<string, string> = {
  all: "All verdicts",
  none: "Awaiting ruling",
  Guilty: "Guilty",
  "Not Guilty": "Not Guilty",
  Dismissed: "Dismissed",
  Other: "Other",
};

function Archive({ user }: { user: User }) {
  const navigate = useNavigate();
  const today = useToday();
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q.trim());
  const [status, setStatus] = useState<string>("all");
  const [verdict, setVerdict] = useState<string>("all");
  const [ftype, setFtype] = useState<string>("all");
  const [review, setReview] = useState<string>("all");
  const [creating, setCreating] = useState(false);

  const cases = useQuery({
    queryKey: ["cases", dq, status, verdict, ftype, review],
    queryFn: () => {
      const p = new URLSearchParams();
      if (dq) p.set("q", dq);
      if (status !== "all") p.set("status", status);
      if (verdict !== "all") p.set("verdict", verdict);
      if (ftype !== "all") p.set("filing_type", ftype);
      if (review !== "all") p.set("review", review);
      const s = p.toString();
      return apiGet<Case[]>(`/cases${s ? `?${s}` : ""}`);
    },
    placeholderData: (prev) => prev,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Judges only</p>
          <h1 className="mt-1 font-heading text-4xl font-semibold tracking-tight">Case Archive</h1>
          <p className="mt-1 text-sm text-muted-foreground">Every filing and case before the Empire RP courts, with decisions and rulings.</p>
        </div>
        <Button onClick={() => setCreating(true)} data-testid="new-case-btn">
          <Plus className="h-4 w-4" /> Manual case
        </Button>
      </div>

      <div className="flex flex-col flex-wrap gap-3 rounded-lg border border-border bg-card p-3 md:flex-row md:items-center">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search case #, title, defendant, charge or judge" className="pl-9" data-testid="case-search-input" />
        </div>
        <div className="flex rounded-md border border-border p-0.5" role="tablist">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              data-testid={`status-filter-${s.toLowerCase()}`}
              className={cn(
                "rounded px-3 py-1.5 text-sm transition-colors duration-150",
                status === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s === "all" ? "All" : s}
            </button>
          ))}
        </div>
        <Select value={ftype} onValueChange={(v: string) => setFtype(v)}>
          <SelectTrigger className="w-full md:w-52" data-testid="type-filter-select">
            <SelectValue>{(v) => TYPE_LABELS[v as string]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(TYPE_LABELS).map(([v, label]) => (
              <SelectItem key={v} value={v} data-testid={`type-filter-option-${v.toLowerCase()}`}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={review} onValueChange={(v: string) => setReview(v)}>
          <SelectTrigger className="w-full md:w-40" data-testid="review-filter-select">
            <SelectValue>{(v) => REVIEW_LABELS[v as string]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(REVIEW_LABELS).map(([v, label]) => (
              <SelectItem key={v} value={v} data-testid={`review-filter-option-${v.toLowerCase()}`}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={verdict} onValueChange={(v: string) => setVerdict(v)}>
          <SelectTrigger className="w-full md:w-48" data-testid="verdict-filter-select">
            <SelectValue>{(v) => VERDICT_LABELS[v as string]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(VERDICT_LABELS).map(([v, label]) => (
              <SelectItem key={v} value={v} data-testid={`verdict-filter-option-${v.toLowerCase().replace(/\s+/g, "-")}`}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table data-testid="cases-table">
          <TableHeader>
            <TableRow>
              <TableHead>Case #</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Defendant</TableHead>
              <TableHead className="hidden lg:table-cell">Charges</TableHead>
              <TableHead>Filed</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Judge</TableHead>
              <TableHead>Decision</TableHead>
              <TableHead>Ruling</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(cases.isError ? [] : cases.data ?? []).map((c) => (
              <TableRow key={c.id} onClick={() => navigate(`/cases/${c.id}`)} className="cursor-pointer transition-colors duration-150 hover:bg-secondary/60" data-testid={`case-row-${c.case_number}`}>
                <TableCell className="whitespace-nowrap font-mono text-xs text-primary">{c.case_number}</TableCell>
                <TableCell><TypeBadge type={c.filing_type} /></TableCell>
                <TableCell className="max-w-[260px] truncate font-medium">{c.title}</TableCell>
                <TableCell>{c.defendant}</TableCell>
                <TableCell className="hidden max-w-[220px] truncate text-muted-foreground lg:table-cell">{c.charges.join(", ") || "—"}</TableCell>
                <TableCell className="font-mono text-xs">{c.filing_date}</TableCell>
                <TableCell><StatusPill status={c.status} /></TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">{c.presiding_judge}</TableCell>
                <TableCell><ReviewPill c={c} /></TableCell>
                <TableCell><VerdictPill verdict={c.ruling?.verdict ?? null} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {cases.isLoading && <p className="p-6 text-sm text-muted-foreground">Loading cases…</p>}
        {cases.isError && <p className="p-6 text-sm text-muted-foreground" data-testid="cases-error">Cases are unavailable right now.</p>}
        {cases.isSuccess && cases.data.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground" data-testid="cases-empty">No cases match these filters.</p>
        )}
      </div>

      <CaseFormDialog
        open={creating}
        onOpenChange={setCreating}
        defaultJudge={user.display_name}
        today={today.data?.today ?? ""}
        onSaved={(c) => navigate(`/cases/${c.id}`)}
      />
    </div>
  );
}

export default function Cases() {
  return <AppShell judgeOnly>{(user) => <Archive user={user} />}</AppShell>;
}
