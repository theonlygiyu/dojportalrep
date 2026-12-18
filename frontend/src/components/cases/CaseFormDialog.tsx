import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/auth";
import type { Case, CaseIn, CaseStatus } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: Case;
  defaultJudge: string;
  today: string;
  onSaved?: (c: Case) => void;
}

function blank(judge: string, today: string): CaseIn {
  return {
    case_number: "",
    title: "",
    defendant: "",
    charges: [],
    filing_date: today,
    status: "Open",
    presiding_judge: judge,
    description: "",
  };
}

function CaseForm({ initial, defaultJudge, today, onSaved, onOpenChange }: Omit<Props, "open">) {
  const qc = useQueryClient();
  const [form, setForm] = useState<CaseIn>(() => (initial ? { ...initial } : blank(defaultJudge, today)));
  const [chargesText, setChargesText] = useState((initial?.charges ?? []).join(", "));
  const set = <K extends keyof CaseIn>(k: K, v: CaseIn[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: (body: CaseIn) => (initial ? apiPut<Case>(`/cases/${initial.id}`, body) : apiPost<Case>("/cases", body)),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ["cases"] });
      qc.setQueryData(["case", c.id], c);
      toast.success(initial ? "Case updated" : `Case ${c.case_number} filed`);
      onOpenChange(false);
      onSaved?.(c);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not save case")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const charges = chargesText.split(",").map((s) => s.trim()).filter(Boolean);
    save.mutate({ ...form, charges });
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="case-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="case_number">Case number</Label>
          <Input id="case_number" required value={form.case_number} onChange={(e) => set("case_number", e.target.value)} placeholder="SA-2026-0042" className="font-mono" data-testid="case-number-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filing_date">Filing date</Label>
          <Input id="filing_date" type="date" required value={form.filing_date} onChange={(e) => set("filing_date", e.target.value)} data-testid="case-filing-date-input" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="title">Title</Label>
        <Input id="title" required value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="State of San Andreas v. …" data-testid="case-title-input" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="defendant">Defendant</Label>
          <Input id="defendant" required value={form.defendant} onChange={(e) => set("defendant", e.target.value)} data-testid="case-defendant-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="presiding_judge">Presiding judge</Label>
          <Input id="presiding_judge" required value={form.presiding_judge} onChange={(e) => set("presiding_judge", e.target.value)} data-testid="case-judge-input" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <div className="space-y-1.5">
          <Label htmlFor="charges">Charges (comma separated)</Label>
          <Input id="charges" value={chargesText} onChange={(e) => setChargesText(e.target.value)} placeholder="Armed Robbery, Evading" data-testid="case-charges-input" />
        </div>
        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select value={form.status} onValueChange={(v: string) => set("status", v as CaseStatus)}>
            <SelectTrigger className="w-full" data-testid="case-status-select">
              <SelectValue>{(v) => String(v)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Open" data-testid="case-status-option-open">Open</SelectItem>
              <SelectItem value="Closed" data-testid="case-status-option-closed">Closed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Summary of the incident, evidence and filings…" data-testid="case-description-input" />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} data-testid="case-form-cancel-btn">
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} data-testid="case-form-submit-btn">
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {initial ? "Save changes" : "File case"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function CaseFormDialog(props: Props) {
  const { open, onOpenChange, initial } = props;
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <DialogContent className="sm:max-w-2xl" data-testid="case-form-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading">{initial ? "Edit case" : "File a new case"}</DialogTitle>
          <DialogDescription>All fields except charges and description are required.</DialogDescription>
        </DialogHeader>
        {open && <CaseForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}
