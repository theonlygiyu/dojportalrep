import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock, FileSearch, Hand, Inbox, UserCheck } from "lucide-react";
import AppShell from "@/components/AppShell";
import { TypeBadge } from "@/components/cases/VerdictStamp";
import { apiGet } from "@/lib/api";
import type { Workload, WorkloadItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const HOUR = 3_600_000;

function since(iso: string, now: number): string {
  const ms = Math.max(0, now - new Date(iso).getTime());
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

// Colour the wait: <24h calm, 1–3 days amber, >3 days red.
function waitCls(iso: string, now: number): string {
  const h = (now - new Date(iso).getTime()) / HOUR;
  if (h >= 72) return "text-red-300";
  if (h >= 24) return "text-amber-300";
  return "text-slate-300";
}

/** Clock aligned to server time, ticking every 30s so wait times stay current. */
function useServerNow(serverTime: string | undefined): number {
  const [tick, setTick] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    if (serverTime) setOffset(new Date(serverTime).getTime() - Date.now());
  }, [serverTime]);
  useEffect(() => {
    const t = window.setInterval(() => setTick(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return tick + offset;
}

function ItemRow({ item, now }: { item: WorkloadItem; now: number }) {
  return (
    <li>
      <Link
        to={`/cases/${item.id}`}
        className="block rounded-lg border border-border bg-background/50 p-3 transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-slate-500"
        data-testid={`workload-item-${item.id}`}
      >
        <div className="flex items-center gap-2">
          <TypeBadge type={item.filing_type} />
          <span className="font-mono text-xs text-primary">{item.case_number}</span>
          {item.evidence_requested && (
            <span className="ml-auto inline-flex items-center gap-1 rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-medium text-purple-200" data-testid="workload-item-evidence">
              <FileSearch className="h-3 w-3" /> Evidence requested
            </span>
          )}
        </div>
        <p className="mt-1.5 truncate text-sm font-medium">{item.title}</p>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> Waiting <span className={cn("font-mono font-semibold", waitCls(item.created_at, now))} data-testid="workload-item-wait">{since(item.created_at, now)}</span>
          </span>
          {item.claimed_at && (
            <span className="inline-flex items-center gap-1" data-testid="workload-item-claimed">
              <Hand className="h-3 w-3" /> Claimed {since(item.claimed_at, now) === "just now" ? "just now" : `${since(item.claimed_at, now)} ago`}
            </span>
          )}
          <span>by {item.filed_by_name}</span>
        </div>
      </Link>
    </li>
  );
}

function Column({
  title, items, now, icon, accent, testId, empty,
}: {
  title: string; items: WorkloadItem[]; now: number; icon: React.ReactNode; accent: string; testId: string; empty: string;
}) {
  const oldest = items[0];
  return (
    <section className={cn("flex flex-col rounded-xl border bg-card p-4", accent)} data-testid={testId}>
      <header className="mb-3 flex items-start gap-2">
        {icon}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-heading font-semibold" data-testid={`${testId}-name`}>{title}</h2>
          <p className="text-xs text-muted-foreground">
            {oldest ? <>Oldest waiting <span className={cn("font-mono", waitCls(oldest.created_at, now))}>{since(oldest.created_at, now)}</span></> : "Nothing pending"}
          </p>
        </div>
        <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-sm font-semibold" data-testid={`${testId}-count`}>{items.length}</span>
      </header>
      {items.length ? (
        <ul className="space-y-2">{items.map((i) => <ItemRow key={i.id} item={i} now={now} />)}</ul>
      ) : (
        <p className="py-4 text-center text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

function Board() {
  const q = useQuery({
    queryKey: ["filings", "workload"],
    queryFn: () => apiGet<Workload>("/filings/workload"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const now = useServerNow(q.data?.server_time);
  const data = q.isError ? undefined : q.data;
  const totalPending = data ? data.unclaimed.length + data.judges.reduce((n, j) => n + j.items.length, 0) : 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Judges only</p>
        <h1 className="mt-1 font-heading text-4xl font-semibold tracking-tight">Workload</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every pending filing, grouped by the judge who claimed it, oldest first.
          {data && <> <span className="font-mono text-foreground" data-testid="workload-total">{totalPending}</span> pending in total.</>}
        </p>
      </div>
      {q.isLoading && <p className="text-sm text-muted-foreground">Loading workload…</p>}
      {q.isError && <p className="text-sm text-muted-foreground" data-testid="workload-error">The workload is unavailable right now.</p>}
      {data && (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Column
            title="Unclaimed"
            items={data.unclaimed}
            now={now}
            icon={<Inbox className="mt-0.5 h-4 w-4 text-orange-300" />}
            accent="border-orange-500/30"
            testId="workload-unclaimed"
            empty="Every pending filing has a judge."
          />
          {data.judges.map((j) => (
            <Column
              key={j.judge_id}
              title={j.judge_name}
              items={j.items}
              now={now}
              icon={<UserCheck className="mt-0.5 h-4 w-4 text-emerald-300" />}
              accent="border-border"
              testId={`workload-judge-${j.judge_id}`}
              empty="No claimed filings."
            />
          ))}
          {data.judges.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground" data-testid="workload-no-claims">
              No judge has claimed a filing yet. Claim one from its case page.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function WorkloadPage() {
  return <AppShell judgeOnly>{() => <Board />}</AppShell>;
}
