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
import { apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/auth";
import type { Case, RulingIn, Verdict } from "@/lib/types";

const VERDICTS: Verdict[] = ["Guilty", "Not Guilty", "Dismissed", "Other"];

function RulingForm({ c, today, onDone }: { c: Case; today: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<RulingIn>(() =>
    c.ruling
      ? { verdict: c.ruling.verdict, sentence: c.ruling.sentence, ruling_date: c.ruling.ruling_date, notes: c.ruling.notes }
      : { verdict: "Guilty", sentence: "", ruling_date: today, notes: "" },
  );
  const set = <K extends keyof RulingIn>(k: K, v: RulingIn[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: (body: RulingIn) => apiPut<Case>(`/cases/${c.id}/ruling`, body),
    onSuccess: (updated) => {
      qc.setQueryData(["case", c.id], updated);
      void qc.invalidateQueries({ queryKey: ["cases"] });
      toast.success("Ruling recorded — case closed");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e, "Could not save ruling")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(form);
  };

  return (
    <form onSubmit={submit} className="space-y-4" data-testid="ruling-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Verdict</Label>
          <Select value={form.verdict} onValueChange={(v: string) => set("verdict", v as Verdict)}>
            <SelectTrigger className="w-full" data-testid="verdict-select">
              <SelectValue>{(v) => String(v)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {VERDICTS.map((v) => (
                <SelectItem key={v} value={v} data-testid={`verdict-option-${v.toLowerCase().replace(/\s+/g, "-")}`}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ruling_date">Ruling date</Label>
          <Input id="ruling_date" type="date" required value={form.ruling_date} onChange={(e) => set("ruling_date", e.target.value)} data-testid="ruling-date-input" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sentence">Sentence / outcome</Label>
        <Input id="sentence" value={form.sentence} onChange={(e) => set("sentence", e.target.value)} placeholder="e.g. 24 months, $10,000 fine" data-testid="ruling-sentence-input" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="notes">Judge's notes</Label>
        <Textarea id="notes" rows={5} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Reasoning behind the ruling…" data-testid="ruling-notes-input" />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} data-testid="ruling-cancel-btn">
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} data-testid="ruling-submit-btn">
          {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {c.ruling ? "Update ruling" : "Record ruling"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function RulingDialog({
  c,
  open,
  onOpenChange,
  today,
}: {
  c: Case;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  today: string;
}) {
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <DialogContent className="sm:max-w-xl" data-testid="ruling-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading">{c.ruling ? "Update ruling" : "Record ruling"}</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{c.case_number}</span> — saving a ruling closes the case.
          </DialogDescription>
        </DialogHeader>
        {open && <RulingForm c={c} today={today} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
