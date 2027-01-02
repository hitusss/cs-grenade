import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { WaypointsIcon } from "lucide-react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { SubmitFailure } from "@/components/submit-failure";
import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { EmptyResult } from "@/features/sync/empty-result";
import { isComplete } from "@/features/sync/is-complete";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import { OpenedTactic } from "./opened-tactic";
import { deleteTactic } from "./tactic-actions";
import { viewing } from "./tactic-editing";
import { TacticEditor } from "./tactic-editor";
import { currentTacticOf } from "./tactic-form";

export function TacticPage({ tacticId }: { tacticId: string }) {
  const access = useAccess();
  const navigate = useNavigate();
  const [entry, details] = useQuery(queries.tactics.byId({ id: tacticId }));
  const { mutateConfirmed, status } = useMutate();
  const { deletion, confirmDelete } = usePendingDelete(tacticId);

  if (!can(access, "tactic.read")) {
    return <RestrictedPage title="Tactics" />;
  }

  if (Deletion.guards.Deleting(deletion)) {
    return <LoadingState label={`Deleting ${deletion.name}…`} />;
  }

  const notice = (
    <EmptyResult details={details} loadingLabel="Loading Tactic…" subject="this Tactic">
      <ContentState
        icon={WaypointsIcon}
        heading="h1"
        title="Tactic not found"
        hint="It may have been deleted. Return to Tactics and choose another Tactic."
      />
    </EmptyResult>
  );

  const openedTactic = () => {
    if (entry !== undefined) {
      return OpenedTactic.Saved({
        tactic: currentTacticOf(entry),
        onDelete: () =>
          void confirmDelete({
            name: entry.name,
            mutation: mutateConfirmed(deleteTactic(tacticId)),
            onDeleted: () => void navigate({ to: "/tactics", replace: true }),
          }),
      });
    } else if (isComplete(details)) {
      return OpenedTactic.Deleted({ notice });
    } else {
      return OpenedTactic.Loading({ notice });
    }
  };

  return (
    <>
      <SubmitFailure status={status} />
      <TacticEditor initial={viewing} opened={openedTactic()} />
    </>
  );
}
