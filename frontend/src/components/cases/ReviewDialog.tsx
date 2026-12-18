import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/auth";
import type { Case, Decision, ReviewIn } from "@/lib/types";

export default function ReviewDialog({
  c,
  decision,
  onOpenChange,
}: {
  c: Case;
  decision: Decision | null;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState("");
  const save = useMutation({
    mutationFn: (body: ReviewIn) => apiPut<Case>(`/filings/${c.id}/review`, body),
    onSuccess: (updated) => {
      qc.setQueryData(["case", c.id], updated);
      void qc.invalidateQueries({ queryKey: ["cases"] });
      void qc.invalidateQueries({ queryKey: ["filings"] });
      const label = `${c.case_number} ${updated.review_status.toLowerCase()}`;
      if (updated.review?.dm_sent) toast.success(`${label}, submitter notified on Discord`);
      else toast.warning(`${label}, but the Discord DM couldn't be delivered (DMs closed or bot not in a shared server)`);
      setNotes("");
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e, "Could not save decision")),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (decision) save.mutate({ decision, notes });
  };

  return (
    <Dialog open={decision !== null} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg" data-testid="review-dialog">
        <DialogHeader>
          <DialogTitle className="font-heading">{decision === "Approved" ? "Approve filing" : "Deny filing"}</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{c.case_number}</span> — the submitter will see your decision and notes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="review-notes">Judge's notes</Label>
            <Textarea
              id="review-notes"
              rows={5}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={decision === "Approved" ? "Conditions, scope or instructions…" : "Reason for denial…"}
              data-testid="review-notes-input"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} data-testid="review-cancel-btn">
              Cancel
            </Button>
            <Button
              type="submit"
              variant={decision === "Denied" ? "destructive" : "default"}
              disabled={save.isPending}
              data-testid="review-submit-btn"
            >
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {decision === "Approved" ? "Approve" : "Deny"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
