import type { ReactNode } from "react";
import { Link, NavLink, Navigate } from "react-router-dom";
import { Loader2, LogOut, Scale, WifiOff, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import RoleBadge from "@/components/RoleBadge";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { isUnauthorized, useMe } from "@/lib/auth";
import { endSession } from "@/lib/session";
import type { ActiveCount, User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { canSeeWarrants, hasRole } from "@/lib/filings";

function navCls({ isActive }: { isActive: boolean }) {
  return cn(
    "rounded-md px-3 py-1.5 text-sm transition-colors duration-150",
    isActive ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
  );
}

/** Live count of approved, unexecuted warrants (polls + refreshes on any filings mutation). */
function WarrantsLink() {
  const q = useQuery({
    queryKey: ["filings", "active-count"],
    queryFn: () => apiGet<ActiveCount>("/filings/warrants/active-count"),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const n = q.isError ? 0 : q.data?.count ?? 0;
  return (
    <NavLink to="/warrants" className={(a) => cn(navCls(a), "inline-flex items-center gap-1.5")} data-testid="nav-warrants-link">
      Warrants
      {n > 0 && (
        <span
          className="flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 font-mono text-[11px] font-semibold text-white"
          title={`${n} approved warrant${n === 1 ? "" : "s"} awaiting execution`}
          data-testid="nav-active-warrants-count"
        >
          {n}
        </span>
      )}
    </NavLink>
  );
}

function Header({ user }: { user: User | undefined }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link to="/dashboard" data-testid="nav-logo" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-amber-500/40 bg-amber-500/10 text-primary">
            <Scale className="h-4 w-4" />
          </span>
          <span className="font-heading text-sm font-semibold leading-tight">
            Empire RP
            <span className="block font-mono text-[10px] font-normal uppercase tracking-[0.2em] text-muted-foreground">
              Dept. of Justice
            </span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 overflow-x-auto">
          <NavLink to="/dashboard" className={navCls} data-testid="nav-dashboard-link">
            Dashboard
          </NavLink>
          <NavLink to="/file" className={navCls} data-testid="nav-new-filing-link">
            New Filing
          </NavLink>
          {canSeeWarrants(user) && <WarrantsLink />}
          {hasRole(user, "judge") && (
            <>
              <NavLink to="/workload" className={navCls} data-testid="nav-workload-link">
                Workload
              </NavLink>
              <NavLink to="/cases" end={false} className={navCls} data-testid="nav-cases-link">
                Case Archive
              </NavLink>
            </>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {user && (
            <div className="hidden items-center gap-2.5 sm:flex">
              {user.avatar_url ? (
                <img src={user.avatar_url} alt="" className="h-8 w-8 rounded-full border border-border" data-testid="nav-avatar" />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5865F2] text-xs font-semibold text-white" data-testid="nav-avatar">
                  {user.display_name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="text-sm" data-testid="nav-username">{user.display_name}</span>
              {user.roles.map((r, i) => (
                <RoleBadge key={r} role={r} testId={i === 0 ? "nav-role-badge" : `nav-role-badge-${r}`} />
              ))}
            </div>
          )}
          <Button variant="outline" size="sm" onClick={() => void endSession("/")} data-testid="sign-out-btn">
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}

/** Auth gate + chrome. `judgeOnly` pages show a restricted panel for other roles (server enforces too). */
export default function AppShell({
  children,
  judgeOnly = false,
}: {
  children: (user: User) => ReactNode;
  judgeOnly?: boolean;
}) {
  const me = useMe();

  if (me.isError && isUnauthorized(me.error)) return <Navigate to="/" replace />;

  let body: ReactNode;
  if (me.isLoading) {
    body = (
      <div className="flex items-center gap-2 py-24 text-muted-foreground" data-testid="shell-loading">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading your profile…
      </div>
    );
  } else if (me.isError || !me.data) {
    body = (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground" data-testid="shell-offline">
        <WifiOff className="h-5 w-5" /> The portal can't reach the server right now. Please try again shortly.
      </div>
    );
  } else if (judgeOnly && !hasRole(me.data, "judge")) {
    body = (
      <div className="max-w-lg rounded-lg border border-border bg-card p-8" data-testid="restricted-panel">
        <Lock className="h-8 w-8 text-primary" />
        <h1 className="mt-4 font-heading text-2xl font-semibold">Judges only</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The case archive is restricted to members holding the Judge role in the Empire RP Discord server.
        </p>
        <Link to="/dashboard" className="mt-5 inline-block text-sm text-primary underline underline-offset-4" data-testid="restricted-back-link">
          Back to dashboard
        </Link>
      </div>
    );
  } else {
    body = children(me.data);
  }

  return (
    <div className="min-h-screen bg-background bg-grain">
      <Header user={me.data} />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">{body}</main>
    </div>
  );
}
