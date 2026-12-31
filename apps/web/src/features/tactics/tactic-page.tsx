import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { Option } from "effect";
import { WaypointsIcon } from "lucide-react";

import { can, mutators, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { SubmitFailure } from "@/components/submit-failure";
import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";
import { EmptyResult } from "@/features/sync/empty-result";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import { currentTacticOf } from "./tactic-draft";
import { viewing } from "./tactic-editing";
import { TacticEditor } from "./tactic-editor";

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

  return (
    <>
      <SubmitFailure status={status} />
      <TacticEditor
        initial={viewing}
        current={Option.map(Option.fromUndefinedOr(entry), currentTacticOf)}
        deleted={!entry && EmptyReason.$is("Missing")(emptyReasonOf(details))}
        unavailable={
          <EmptyResult details={details} loadingLabel="Loading Tactic…" subject="this Tactic">
            <ContentState
              icon={WaypointsIcon}
              heading="h1"
              title="Tactic not found"
              hint="It may have been deleted. Return to Tactics and choose another Tactic."
            />
          </EmptyResult>
        }
        onDelete={(name) =>
          void confirmDelete({
            name,
            mutation: mutateConfirmed(mutators.tactics.delete({ id: tacticId })),
            onDeleted: () => void navigate({ to: "/tactics", replace: true }),
          })
        }
      />
    </>
  );
}
