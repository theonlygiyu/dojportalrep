import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Gavel, Loader2, RefreshCw, Scale, Shield, User as UserIcon, Users, XCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import DiscordIcon from "@/components/DiscordIcon";
import RoleBadge from "@/components/RoleBadge";
import { ApiError, apiGet, apiPost } from "@/lib/api";
import { errorMessage, useMe } from "@/lib/auth";
import { beginSession, endSession } from "@/lib/session";
import type { AuthResult, AuthUrlResponse, ConfigStatus, User } from "@/lib/types";
import { cn } from "@/lib/utils";

type Status = "loading" | "idle" | "waiting" | "success" | "error";
const STATE_KEY = "doj_pending_oauth_state";
const HERO_IMG =
  "https://images.unsplash.com/photo-1788784519586-0a14c5b55f0a?crop=entropy&cs=srgb&fm=jpg&q=80&w=1400";

const discordBtn = "w-full bg-[#5865F2] text-white hover:bg-[#4752C4] transition-colors duration-150";

function Panel({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <div
      data-testid={testId}
      className="animate-rise w-full max-w-md space-y-5 rounded-xl border border-border bg-card/90 p-8 shadow-2xl shadow-black/40 backdrop-blur-xl"
    >
      {children}
    </div>
  );
}

function RedirectHelp({ redirectUri }: { redirectUri: string }) {
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-left" data-testid="redirect-uri-help">
      <p className="text-sm font-medium">You need to register this Redirect URI in Discord:</p>
      <code className="block break-all rounded bg-background/60 px-3 py-2 font-mono text-xs text-primary" data-testid="redirect-uri-value">
        {redirectUri}
      </code>
      <p className="text-xs text-muted-foreground">
        Go to{" "}
        <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2" data-testid="discord-dev-portal-link">
          Discord Developer Portal
        </a>{" "}
        → your app → OAuth2 → Redirects → Add Redirect, then paste the URL above.
      </p>
    </div>
  );
}

function ConnectedCard({ user }: { user: User }) {
  return (
    <Panel testId="connect-already-connected">
      <CheckCircle2 className="h-11 w-11 text-emerald-400" />
      <div>
        <h1 className="font-heading text-2xl font-semibold">Discord Connected</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your Discord account <span className="font-medium text-foreground">@{user.discord_username}</span> is linked.
        </p>
      </div>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        Clearance: <RoleBadge role={user.role} testId="connect-role-badge" />
      </div>
      <div className="flex gap-3">
        <Link to="/dashboard" className={cn(buttonVariants(), "flex-1")} data-testid="go-to-dashboard-btn">
          Go to Dashboard
        </Link>
        <Button variant="outline" onClick={() => void endSession("/")} data-testid="connect-sign-out-btn">
          Sign out
        </Button>
      </div>
    </Panel>
  );
}

const ROLES = [
  { Icon: Gavel, name: "Judge", text: "Approve or deny filings, keep the case archive" },
  { Icon: Shield, name: "LSPD", text: "Request search, arrest and raid warrants" },
  { Icon: UserIcon, name: "Everyone", text: "File subpoenas, civil suits and restraining orders" },
];

export default function Connect() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useMe();
  const config = useQuery({ queryKey: ["auth-config"], queryFn: () => apiGet<ConfigStatus>("/auth/config"), retry: false });
  const [status, setStatus] = useState<Status>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [notInGuild, setNotInGuild] = useState(false);
  const [botMissing, setBotMissing] = useState(false);
  const [waitNotice, setWaitNotice] = useState("");
  const [checking, setChecking] = useState(false);
  const calledRef = useRef(false);

  const redirectUri = `${window.location.origin}/discord-connect`;
  const inIframe = typeof window !== "undefined" && window.self !== window.top;

  const fail = (e: unknown, fallback: string) => {
    const msg = errorMessage(e, fallback);
    const guild = msg.startsWith("not_in_guild:");
    const bot = msg.startsWith("bot_not_in_guild:");
    setNotInGuild(guild);
    setBotMissing(bot);
    setErrorMsg(msg.replace(/^(bot_)?not_in_guild:/, "").trim());
    setStatus("error");
  };

  const finish = (user: User) => {
    beginSession();
    qc.setQueryData(["me"], user);
    sessionStorage.removeItem(STATE_KEY);
    setStatus("success");
    window.setTimeout(() => navigate("/dashboard", { replace: true }), 1500);
  };

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const error = params.get("error");
    const errorDescription = params.get("error_description");

    if (error) {
      setErrorMsg(errorDescription || `Discord returned: ${error}`);
      setStatus("error");
      window.history.replaceState(null, "", "/discord-connect");
      return;
    }
    if (!code || !state) {
      setStatus("idle");
      return;
    }
    window.history.replaceState(null, "", "/discord-connect");
    apiPost<AuthResult>("/auth/discord/callback", { code, state })
      .then((res) => finish(res.user))
      .catch((e: unknown) => fail(e, "Failed to connect Discord"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnect = async () => {
    setStatus("loading");
    setWaitNotice("");
    setNotInGuild(false);
    setBotMissing(false);
    try {
      const res = await apiGet<AuthUrlResponse>(`/auth/discord/url?redirect_uri=${encodeURIComponent(redirectUri)}`);
      sessionStorage.setItem(STATE_KEY, res.state);
      if (inIframe) {
        // Discord blocks being loaded inside a frame — use a top-level tab instead
        window.open(res.auth_url, "_blank", "noopener,noreferrer");
        setStatus("waiting");
      } else {
        window.location.href = res.auth_url;
      }
    } catch (e) {
      fail(e, "Failed to get Discord authorization URL");
    }
  };

  const handleCheck = async () => {
    setWaitNotice("");
    setChecking(true);
    const state = sessionStorage.getItem(STATE_KEY);
    try {
      if (state) {
        const res = await apiPost<AuthResult>("/auth/discord/claim", { state });
        finish(res.user);
        return;
      }
      const user = await apiGet<User>("/auth/me");
      finish(user);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 401)) {
        setWaitNotice("Not connected yet — finish authorizing in the Discord tab, then check again.");
      } else if (e instanceof ApiError && e.status === 400) {
        fail(e, "Sign-in failed");
      } else {
        setWaitNotice("Could not check the connection yet. Please try again.");
      }
    } finally {
      setChecking(false);
    }
  };

  const isRedirectError = /redirect|invalid_grant/i.test(errorMsg);

  let card: ReactNode;
  if (me.data && status !== "success" && status !== "loading" && status !== "waiting") {
    card = <ConnectedCard user={me.data} />;
  } else if (status === "loading" || (status === "idle" && me.isLoading)) {
    card = (
      <Panel testId="connect-loading">
        <Loader2 className="h-11 w-11 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Connecting your Discord account…</p>
      </Panel>
    );
  } else if (status === "waiting") {
    card = (
      <Panel testId="connect-waiting">
        <ExternalLink className="h-11 w-11 text-[#5865F2]" />
        <div>
          <h1 className="font-heading text-2xl font-semibold">Finish in the Discord tab</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We opened Discord in a new tab. Authorize the app there, then come back and check the connection.
          </p>
        </div>
        {waitNotice && <p className="text-xs text-destructive" data-testid="wait-notice">{waitNotice}</p>}
        <div className="flex flex-col gap-2 pt-1">
          <Button onClick={handleCheck} disabled={checking} className={discordBtn} data-testid="check-connection-btn">
            {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} I've authorized — check connection
          </Button>
          <Button onClick={handleConnect} variant="outline" className="w-full" data-testid="reopen-discord-btn">
            Reopen Discord
          </Button>
          <Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => setStatus("idle")} data-testid="waiting-cancel-btn">
            Cancel
          </Button>
        </div>
      </Panel>
    );
  } else if (status === "success") {
    card = (
      <Panel testId="connect-success">
        <CheckCircle2 className="h-11 w-11 text-emerald-400" />
        <h1 className="font-heading text-2xl font-semibold">Discord Connected!</h1>
        <p className="text-sm text-muted-foreground">Redirecting to your dashboard…</p>
      </Panel>
    );
  } else if (status === "error") {
    card = (
      <Panel testId="connect-error">
        {notInGuild ? <Users className="h-11 w-11 text-primary" /> : <XCircle className="h-11 w-11 text-destructive" />}
        <div>
          <h1 className="font-heading text-2xl font-semibold">{notInGuild ? "Join the Empire RP server first" : botMissing ? "Bot isn't in the server yet" : "Connection Failed"}</h1>
          <p className="mt-2 text-sm text-muted-foreground" data-testid="connect-error-message">{errorMsg}</p>
        </div>
        {isRedirectError && <RedirectHelp redirectUri={redirectUri} />}
        {botMissing && (
          <div className="space-y-2 rounded-lg border border-[#5865F2]/40 bg-[#5865F2]/10 p-4 text-left" data-testid="bot-invite-help">
            <p className="text-sm font-medium">Server admin: add the DOJ Portal bot to Empire RP</p>
            <p className="text-xs text-muted-foreground">
              The bot reads members' roles. Without it in the server, nobody can sign in. You need "Manage Server" permission to invite it.
            </p>
            {config.data?.bot_invite_url && (
              <a
                href={config.data.bot_invite_url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ size: "sm" }), discordBtn)}
                data-testid="bot-invite-link"
              >
                <DiscordIcon className="h-4 w-4" /> Invite bot to server
              </a>
            )}
          </div>
        )}
        <div className="flex gap-3 pt-1">
          <Button onClick={handleConnect} className="flex-1" data-testid="try-again-btn">
            Try Again
          </Button>
          <Button variant="outline" onClick={() => setStatus("idle")} data-testid="error-back-btn">
            Back
          </Button>
        </div>
      </Panel>
    );
  } else {
    const notConfigured = config.data && !config.data.configured;
    card = (
      <Panel testId="connect-idle">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#5865F2]/15 text-[#5865F2]">
          <DiscordIcon className="h-8 w-8" />
        </div>
        <div>
          <h1 className="font-heading text-2xl font-semibold">Connect Your Discord</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Link your Discord account to verify your Empire RP role. Your DOJ permissions — civilian, LSPD, or judge — are determined by your Discord server roles.
          </p>
        </div>
        <Button onClick={handleConnect} size="lg" className={discordBtn} data-testid="discord-connect-btn">
          <DiscordIcon className="h-4 w-4" /> Continue with Discord
        </Button>
        {notConfigured && (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-red-300" data-testid="config-missing-notice">
            Sign-in isn't set up yet. Missing: {config.data?.missing.join(", ")}
          </p>
        )}
      </Panel>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <img src={HERO_IMG} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
      <div className="absolute inset-0 bg-gradient-to-r from-background via-background/90 to-background/60" />
      <div className="relative mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-12 lg:grid-cols-[1.15fr_1fr]">
        <section className="space-y-8">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-primary">
              <Scale className="h-5 w-5" />
            </span>
            <span className="font-mono text-xs uppercase tracking-[0.3em] text-muted-foreground">Empire RP · Department of Justice</span>
          </div>
          <h2 className="max-w-xl font-heading text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
            The bench, the badge and the <span className="text-primary">public record</span>.
          </h2>
          <p className="max-w-lg text-base text-muted-foreground">
            Sign in with Discord. Your roles in the Empire RP server decide your clearance — no passwords, no extra accounts.
          </p>
          <ul className="grid max-w-lg gap-3">
            {ROLES.map(({ Icon, name, text }) => (
              <li key={name} className="flex items-center gap-3 rounded-lg border border-border/70 bg-card/50 px-4 py-3 backdrop-blur" data-testid={`role-info-${name.toLowerCase()}`}>
                <Icon className="h-4 w-4 text-primary" />
                <span className="w-20 font-heading text-sm font-semibold">{name}</span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="flex justify-center lg:justify-end">{card}</section>
      </div>
    </div>
  );
}
