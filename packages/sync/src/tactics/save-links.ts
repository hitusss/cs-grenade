import type { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import type { TacticDraft } from "@cs-grenade/contracts/tactics";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect } from "effect";

import { operation } from "../database.ts";
import { syncOperation } from "../telemetry-names.ts";

export const saveLinks = Effect.fn(syncOperation("Tactics.saveLinks"))(function* (
  tx: Transaction<SyncSchema>,
  {
    tactic,
    previous,
  }: { readonly tactic: TacticDraft; readonly previous: ReadonlyArray<GrenadeLineupId> },
) {
  const removed = Array.difference(previous, tactic.grenadeLineupIds);
  const added = Array.difference(tactic.grenadeLineupIds, previous);

  for (const grenadeLineupId of removed) {
    yield* operation("Tactics.unlink", () =>
      tx.mutate.tacticGrenadeLineup.delete({ tacticId: tactic.id, grenadeLineupId }),
    );
  }
  for (const grenadeLineupId of added) {
    yield* operation("Tactics.link", () =>
      tx.mutate.tacticGrenadeLineup.insert({ tacticId: tactic.id, grenadeLineupId }),
    );
  }
});
