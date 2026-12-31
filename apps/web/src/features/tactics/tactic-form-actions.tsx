import { useDiscardChanges } from "@/components/discard-changes";
import { Button } from "@/components/ui/button";
import { saveLabelOf, SubmitStatus } from "@/lib/submit-status";

export function TacticFormActions({
  formId,
  saveStatus,
  canSave,
  idleLabel,
  hasChanges,
  onCancel,
}: {
  formId: string;
  saveStatus: SubmitStatus;
  canSave: boolean;
  idleLabel: string;
  hasChanges: boolean;
  onCancel: () => void;
}) {
  const { close, confirmation } = useDiscardChanges({
    hasChanges,
    isSaving: SubmitStatus.guards.Submitting(saveStatus),
    onDiscard: onCancel,
  });

  return (
    <>
      <Button variant="outline" onClick={close}>
        Cancel
      </Button>
      <Button type="submit" form={formId} disabled={!canSave}>
        {saveLabelOf(saveStatus, idleLabel)}
      </Button>
      {confirmation}
    </>
  );
}
