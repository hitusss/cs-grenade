import { SubmitFailure } from "@/components/submit-failure";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { saveLabelOf, SubmitStatus } from "@/lib/submit-status";

export function SaveDialogFooter({
  saveStatus,
  onClose,
  canSave,
  idleLabel,
}: {
  saveStatus: SubmitStatus;
  onClose: () => void;
  canSave: boolean;
  idleLabel: string;
}) {
  const isSubmitting = SubmitStatus.guards.Submitting(saveStatus);
  return (
    <>
      <SubmitFailure status={saveStatus} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting || !canSave}>
          {saveLabelOf(saveStatus, idleLabel)}
        </Button>
      </DialogFooter>
    </>
  );
}
