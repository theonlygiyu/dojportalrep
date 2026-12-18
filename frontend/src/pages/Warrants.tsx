import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import AppShell from "@/components/AppShell";
import FilingTable from "@/components/cases/FilingTable";
import { buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { canRequestWarrants, canSeeWarrants } from "@/lib/filings";
import type { Case, User } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILTERS = ["all", "Pending", "Approved", "Denied", "Pulled"] as const;

function Board({ user }: { user: User }) {
  const [review, setReview] = useState<string>("all");
  const q = useQuery({
    queryKey: ["filings", "warrants", review],
    queryFn: () => apiGet<Case[]>(`/filings/warrants${review !== "all" ? `?review=${review}` : ""}`),
    placeholderData: (p) => p,
  });
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.25em] text-blue-300">LSPD & judges</p>
          <h1 className="mt-1 font-heading text-4xl font-semibold tracking-tight">Warrant Board</h1>
          <p className="mt-1 text-sm text-muted-foreground">Every search, arrest and raid warrant request. Approved warrants stay active until executed or pulled by a judge.</p>
        </div>
        {canRequestWarrants(user) && (
          <Link to="/file" className={buttonVariants()} data-testid="request-warrant-btn">
            <Plus className="h-4 w-4" /> Request warrant
          </Link>
        )}
      </div>
      <div className="flex w-fit rounded-md border border-border bg-card p-0.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setReview(f)}
            data-testid={`warrant-filter-${f.toLowerCase()}`}
            className={cn(
              "rounded px-3 py-1.5 text-sm transition-colors duration-150",
              review === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {f === "all" ? "All" : f}
          </button>
        ))}
      </div>
      <FilingTable rows={q.data} loading={q.isLoading} error={q.isError} empty="No warrant requests here." showFiler testId="warrants-table" />
    </div>
  );
}

export default function Warrants() {
  return (
    <AppShell>
      {(user) =>
        canSeeWarrants(user) ? (
          <Board user={user} />
        ) : (
          <div className="max-w-lg rounded-lg border border-border bg-card p-8" data-testid="warrants-restricted">
            <h1 className="font-heading text-2xl font-semibold">LSPD only</h1>
            <p className="mt-2 text-sm text-muted-foreground">The warrant board is for LSPD members and judges.</p>
          </div>
        )
      }
    </AppShell>
  );
}
