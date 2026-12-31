import type { GrenadeLineup } from "@cs-grenade/sync";

import { useQuery } from "@rocicorp/zero/react";
import { Option } from "effect";

import { can, queries } from "@cs-grenade/sync";

import { ConfirmButton } from "@/components/confirmation";
import { useAccess } from "@/features/access/access-provider";
import { isConfirmed } from "@/features/sync/is-confirmed";
import { formatGrenadeLineupDeletion } from "./format-grenade-lineup-deletion";

export function DeleteGrenadeLineupButton({
  grenadeLineup,
  onConfirm,
}: {
  grenadeLineup: GrenadeLineup;
  onConfirm: () => void;
}) {
  const access = useAccess();
  const [tactics = [], tacticDetails] = useQuery(
    can(access, "tactic.read") && queries.tactics.linkingTo({ grenadeLineupId: grenadeLineup.id }),
  );
  const tacticCount = isConfirmed(tacticDetails) ? Option.some(tactics.length) : Option.none();

  return (
    <ConfirmButton
      title={`Delete ${grenadeLineup.name}?`}
      description={formatGrenadeLineupDeletion(tacticCount)}
      action="Delete Grenade Lineup"
      onConfirm={onConfirm}
    >
      Delete Grenade Lineup
    </ConfirmButton>
  );
}
