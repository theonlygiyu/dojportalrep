import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, ImageIcon, Link2, Loader2, Lock, Plus, Upload, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiPost, apiUpload } from "@/lib/api";
import { errorMessage } from "@/lib/auth";
import {
  ACCEPT_FILES, FILING_BY_CODE, FILING_TYPES, MAX_FILE_MB, canRequestWarrants, fileAllowed, formatBytes, linkLabel,
} from "@/lib/filings";
import type { Case, FilingIn, FilingType, User } from "@/lib/types";
import { cn } from "@/lib/utils";

function TypePicker({ user, value, onChange }: { user: User; value: FilingType | null; onChange: (t: FilingType) => void }) {
  const warrantsOk = canRequestWarrants(user);
  const groups = [
    { label: "Court filings — open to everyone", items: FILING_TYPES.filter((f) => !f.warrant) },
    { label: "Warrants — LSPD only", items: FILING_TYPES.filter((f) => f.warrant) },
  ];
  return (
    <div className="space-y-6">
      {groups.map((g) => (
        <div key={g.label} className="space-y-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">{g.label}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {g.items.map((f) => {
              const locked = f.warrant && !warrantsOk;
              const active = value === f.code;
              return (
                <button
                  key={f.code}
                  type="button"
                  disabled={locked}
                  onClick={() => onChange(f.code)}
                  data-testid={`filing-type-${f.code}`}
                  className={cn(
                    "group relative rounded-lg border bg-card p-4 text-left transition-[border-color,background-color,transform] duration-150",
                    active ? "border-primary bg-amber-500/[0.07]" : "border-border hover:-translate-y-0.5 hover:border-slate-500",
                    locked && "cursor-not-allowed opacity-45 hover:translate-y-0 hover:border-border",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <f.Icon className={cn("h-5 w-5", f.warrant ? "text-blue-300" : "text-primary")} />
                    {locked ? <Lock className="h-3.5 w-3.5 text-muted-foreground" /> : <span className="font-mono text-[11px] text-muted-foreground">{f.code}</span>}
                  </div>
                  <p className="mt-3 font-heading font-semibold">{f.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{locked ? "Requires the LSPD role" : f.blurb}</p>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function FilingForm({ type, onBack }: { type: FilingType; onBack: () => void }) {
  const meta = FILING_BY_CODE[type];
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [defendant, setDefendant] = useState("");
  const [charges, setCharges] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  const [linkDraft, setLinkDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState<"" | "filing" | "uploading">("");

  const addFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list);
    const bad = incoming.filter((f) => !fileAllowed(f));
    const big = incoming.filter((f) => fileAllowed(f) && f.size > MAX_FILE_MB * 1024 * 1024);
    if (bad.length) toast.error(`Not allowed: ${bad.map((f) => f.name).join(", ")} — use .docx or images`);
    if (big.length) toast.error(`Over ${MAX_FILE_MB} MB: ${big.map((f) => f.name).join(", ")}`);
    const ok = incoming.filter((f) => fileAllowed(f) && f.size <= MAX_FILE_MB * 1024 * 1024);
    setFiles((cur) => [...cur, ...ok].slice(0, 15));
  };

  const addLink = () => {
    const v = linkDraft.trim();
    if (!v) return;
    if (!/^https?:\/\//i.test(v)) {
      toast.error("Links must start with https://");
      return;
    }
    if (!links.includes(v)) setLinks((l) => [...l, v]);
    setLinkDraft("");
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const pendingLink = linkDraft.trim();
    const allLinks = pendingLink && /^https?:\/\//i.test(pendingLink) && !links.includes(pendingLink) ? [...links, pendingLink] : links;
    const body: FilingIn = {
      filing_type: type,
      title,
      defendant,
      charges: charges.split(",").map((s) => s.trim()).filter(Boolean),
      location,
      description,
      links: allLinks,
    };
    setBusy("filing");
    let created: Case;
    try {
      created = await apiPost<Case>("/filings", body);
    } catch (err) {
      setBusy("");
      toast.error(errorMessage(err, "Could not submit filing"));
      return;
    }
    if (files.length) {
      setBusy("uploading");
      const form = new FormData();
      files.forEach((f) => form.append("files", f));
      try {
        await apiUpload<Case>(`/filings/${created.id}/attachments`, form);
      } catch (err) {
        const msg = err instanceof ApiError ? errorMessage(err) : "Upload failed";
        toast.error(`Filed, but files didn't upload: ${msg}. You can add them from the case page.`);
      }
    }
    void qc.invalidateQueries({ queryKey: ["filings"] });
    void qc.invalidateQueries({ queryKey: ["cases"] });
    toast.success(`Filed as ${created.case_number}`);
    navigate(`/cases/${created.id}`);
  };

  return (
    <form onSubmit={submit} className="animate-rise grid gap-6 lg:grid-cols-[1.4fr_1fr]" data-testid="filing-form">
      <section className="space-y-5 rounded-xl border border-border bg-card p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <meta.Icon className={cn("h-5 w-5", meta.warrant ? "text-blue-300" : "text-primary")} />
            <h2 className="font-heading text-xl font-semibold" data-testid="filing-form-type">{meta.name}</h2>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onBack} data-testid="change-type-btn">Change type</Button>
        </div>
        <p className="rounded-md border border-border bg-background/50 px-3 py-2 font-mono text-xs text-muted-foreground">
          Case number is assigned automatically: <span className="text-primary">{type}-MM/DD/YYYY-#</span>
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="f-title">Title</Label>
          <Input id="f-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={meta.titlePlaceholder} data-testid="filing-title-input" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="f-subject">{meta.subjectLabel}</Label>
            <Input id="f-subject" required value={defendant} onChange={(e) => setDefendant(e.target.value)} data-testid="filing-subject-input" />
          </div>
          {meta.showLocation && (
            <div className="space-y-1.5">
              <Label htmlFor="f-location">Location</Label>
              <Input id="f-location" required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Address / area" data-testid="filing-location-input" />
            </div>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-charges">{meta.chargesLabel}</Label>
          <Input id="f-charges" value={charges} onChange={(e) => setCharges(e.target.value)} data-testid="filing-charges-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-desc">{meta.descriptionLabel}</Label>
          <Textarea id="f-desc" required rows={7} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="filing-description-input" />
        </div>
      </section>

      <aside className="space-y-5">
        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 font-heading font-semibold"><Upload className="h-4 w-4 text-primary" /> Evidence files</h3>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            onClick={() => fileInput.current?.click()}
            className={cn(
              "cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition-colors duration-150",
              dragOver ? "border-primary bg-amber-500/5" : "border-border hover:border-slate-500",
            )}
            data-testid="file-dropzone"
          >
            <Upload className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="mt-2 text-sm">Drop files or click to browse</p>
            <p className="mt-1 text-xs text-muted-foreground">.docx and images (png, jpg, gif, webp, heic, tiff…) · up to {MAX_FILE_MB} MB each</p>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT_FILES}
              className="hidden"
              onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }}
              data-testid="file-input"
            />
          </div>
          {files.length > 0 && (
            <ul className="space-y-1.5" data-testid="selected-files">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-md border border-border bg-background/50 px-2.5 py-1.5 text-sm">
                  {f.type.startsWith("image/") ? <ImageIcon className="h-4 w-4 text-primary" /> : <FileText className="h-4 w-4 text-blue-300" />}
                  <span className="flex-1 truncate">{f.name}</span>
                  <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                  <button type="button" onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive" data-testid={`remove-file-${i}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h3 className="flex items-center gap-2 font-heading font-semibold"><Link2 className="h-4 w-4 text-primary" /> Video links</h3>
          <p className="text-xs text-muted-foreground">Medal clips, YouTube videos or any other link.</p>
          <div className="flex gap-2">
            <Input
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }}
              placeholder="https://medal.tv/… or https://youtu.be/…"
              data-testid="link-input"
            />
            <Button type="button" variant="outline" size="icon" onClick={addLink} data-testid="add-link-btn"><Plus className="h-4 w-4" /></Button>
          </div>
          {links.length > 0 && (
            <ul className="space-y-1.5" data-testid="added-links">
              {links.map((l) => (
                <li key={l} className="flex items-center gap-2 rounded-md border border-border bg-background/50 px-2.5 py-1.5 text-sm">
                  <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] uppercase">{linkLabel(l)}</span>
                  <span className="flex-1 truncate text-muted-foreground">{l}</span>
                  <button type="button" onClick={() => setLinks((cur) => cur.filter((x) => x !== l))} className="text-muted-foreground hover:text-destructive" data-testid="remove-link-btn">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Button type="submit" size="lg" className="w-full" disabled={busy !== ""} data-testid="submit-filing-btn">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy === "uploading" ? "Uploading files…" : busy === "filing" ? "Filing…" : `Submit ${meta.name}`}
        </Button>
      </aside>
    </form>
  );
}

function NewFilingBody({ user }: { user: User }) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("type") as FilingType | null;
  const type = raw && FILING_BY_CODE[raw] && (!FILING_BY_CODE[raw].warrant || canRequestWarrants(user)) ? raw : null;
  const setType = (t: FilingType | null) => setParams(t ? { type: t } : {}, { replace: true });

  return (
    <div className="space-y-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">New filing</p>
        <h1 className="mt-1 font-heading text-4xl font-semibold tracking-tight">{type ? `File a ${FILING_BY_CODE[type].name.toLowerCase()}` : "What are you filing?"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">A judge reviews every filing and approves or denies it.</p>
      </div>
      {type ? <FilingForm key={type} type={type} onBack={() => setType(null)} /> : <TypePicker user={user} value={type} onChange={setType} />}
    </div>
  );
}

export default function NewFiling() {
  return <AppShell>{(user) => <NewFilingBody user={user} />}</AppShell>;
}
