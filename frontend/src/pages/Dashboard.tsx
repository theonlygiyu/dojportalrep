import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, FilePlus2 } from "lucide-react";
import AppShell from "@/components/AppShell";
import RoleBadge from "@/components/RoleBadge";
import FilingTable from "@/components/cases/FilingTable";
import { buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { canSeeWarrants, hasRole } from "@/lib/filings";
import type { Case, User } from "@/lib/types";

function roleCopy(user: User): string {
  if (hasRole(user, "judge")) return "You hold the Judge role: you review every filing, approve or deny it, and manage the case archive.";
  if (hasRole(user, "lscso")) return "You hold the LSPD role: on top of court filings you can request search, arrest and raid warrants.";
  return "You can file subpoenas, civil suits and restraining orders. A judge reviews each one.";
}

function JudgePanel() {
  const cases = useQuery({ queryKey: ["cases", "", "all", "all", "all", "all"], queryFn: () => apiGet<Case[]>("/cases") });
  const list = cases.data ?? [];
  const stats = [
    { label: "Awaiting review", value: list.filter((c) => c.review_status === "Pending").length, id: "pending" },
    { label: "Open cases", value: list.filter((c) => c.status === "Open").length, id: "open" },
    { label: "Approved warrants", value: list.filter((c) => c.review_status === "Approved" && c.filing_type && ["SWR", "AWR", "RWR"].includes(c.filing_type) && !c.execution).length, id: "approved-warrants" },
    { label: "Total in archive", value: list.length, id: "total" },
  ];
  const pending = list.filter((c) => c.review_status === "Pending");
  return (
    <section className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.id} className="rounded-lg border border-border bg-card p-4" data-testid={`stat-${s.id}`}>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{s.label}</p>
            <p className="mt-2 font-heading text-3xl font-semibold">{cases.isError ? "—" : s.value}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-xl font-semibold">Awaiting your review</h2>
        <Link to="/cases" className={buttonVariants({ size: "sm", variant: "outline" })} data-testid="open-archive-btn">
          Case archive <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <FilingTable rows={pending} loading={cases.isLoading} error={cases.isError} empty="Nothing waiting — all filings are reviewed." showFiler testId="pending-review-table" />
    </section>
  );
}

function WarrantsPeek() {
  const q = useQuery({ queryKey: ["filings", "warrants", "all"], queryFn: () => apiGet<Case[]>("/filings/warrants") });
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-xl font-semibold">Latest warrant requests</h2>
        <Link to="/warrants" className={buttonVariants({ size: "sm", variant: "outline" })} data-testid="open-warrants-btn">
          Warrant board <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <FilingTable rows={q.data?.slice(0, 5)} loading={q.isLoading} error={q.isError} empty="No warrant requests yet." showFiler testId="warrants-peek-table" />
    </section>
  );
}

function MyFilings() {
  const q = useQuery({ queryKey: ["filings", "mine"], queryFn: () => apiGet<Case[]>("/filings/mine") });
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-xl font-semibold">My filings</h2>
        <Link to="/file" className={buttonVariants({ size: "sm" })} data-testid="dashboard-new-filing-btn">
          <FilePlus2 className="h-3.5 w-3.5" /> New filing
        </Link>
      </div>
      <FilingTable rows={q.data} loading={q.isLoading} error={q.isError} empty="You haven't filed anything yet." testId="my-filings-table" />
    </section>
  );
}

function Profile({ user }: { user: User }) {
  return (
    <section className="animate-rise relative overflow-hidden rounded-xl border border-border bg-card p-6 sm:p-8" data-testid="profile-card">
      <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-500/10 blur-3xl" />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
        {user.avatar_url ? (
          <img src={user.avatar_url} alt="" className="h-20 w-20 rounded-2xl border border-border" data-testid="profile-avatar" />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#5865F2] font-heading text-3xl font-semibold text-white" data-testid="profile-avatar">
            {user.display_name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-3xl font-semibold tracking-tight" data-testid="profile-display-name">{user.display_name}</h1>
            {user.roles.map((r, i) => (
              <RoleBadge key={r} role={r} testId={i === 0 ? "profile-role-badge" : `profile-role-badge-${r}`} />
            ))}
          </div>
          <p className="font-mono text-sm text-muted-foreground" data-testid="profile-username">@{user.discord_username}</p>
          <p className="max-w-2xl text-sm text-muted-foreground" data-testid="profile-role-copy">{roleCopy(user)}</p>
        </div>
      </div>
    </section>
  );
}

export default function Dashboard() {
  return (
    <AppShell>
      {(user) => (
        <div className="space-y-10">
          <Profile user={user} />
          {hasRole(user, "judge") && <JudgePanel />}
          {canSeeWarrants(user) && !hasRole(user, "judge") && <WarrantsPeek />}
          <MyFilings />
        </div>
      )}
    </AppShell>
  );
}
