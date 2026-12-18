import { useNavigate } from "react-router-dom";
import { Paperclip } from "lucide-react";
import { ReviewPill, TypeBadge } from "@/components/cases/VerdictStamp";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Case } from "@/lib/types";

/** Compact list of filings (dashboard "My filings", warrants board). */
export default function FilingTable({
  rows,
  loading,
  error,
  empty,
  showFiler = false,
  testId,
}: {
  rows: Case[] | undefined;
  loading: boolean;
  error: boolean;
  empty: string;
  showFiler?: boolean;
  testId: string;
}) {
  const navigate = useNavigate();
  const list = error ? [] : rows ?? [];
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card" data-testid={testId}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Case #</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Title</TableHead>
            <TableHead className="hidden md:table-cell">Subject</TableHead>
            {showFiler && <TableHead className="hidden md:table-cell">Requested by</TableHead>}
            <TableHead>Decision</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((c) => (
            <TableRow
              key={c.id}
              onClick={() => navigate(`/cases/${c.id}`)}
              className="cursor-pointer transition-colors duration-150 hover:bg-secondary/60"
              data-testid={`filing-row-${c.id}`}
            >
              <TableCell className="whitespace-nowrap font-mono text-xs text-primary" data-testid="filing-row-number">{c.case_number}</TableCell>
              <TableCell><TypeBadge type={c.filing_type} /></TableCell>
              <TableCell className="max-w-[260px] truncate font-medium">
                {c.title}
                {c.attachments.length > 0 && (
                  <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                    <Paperclip className="h-3 w-3" />{c.attachments.length}
                  </span>
                )}
              </TableCell>
              <TableCell className="hidden text-muted-foreground md:table-cell">{c.defendant}</TableCell>
              {showFiler && <TableCell className="hidden text-muted-foreground md:table-cell">{c.filed_by_name}</TableCell>}
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  <ReviewPill c={c} />
                  {c.claim && c.review_status === "Pending" && (
                    <span className="text-[11px] text-muted-foreground" data-testid="filing-row-claim">Claimed by {c.claim.judge_name}</span>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {loading && <p className="p-5 text-sm text-muted-foreground">Loading…</p>}
      {error && <p className="p-5 text-sm text-muted-foreground">Filings are unavailable right now.</p>}
      {!loading && !error && list.length === 0 && <p className="p-5 text-sm text-muted-foreground" data-testid={`${testId}-empty`}>{empty}</p>}
    </div>
  );
}
