import type { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import type { TacticId } from "@cs-grenade/contracts/tactics";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect } from "effect";

import { operation } from "../database.ts";

export const saveLinks = Effect.fn("Tactics.saveLinks")(function* (
  tx: Transaction<SyncSchema>,
  {
    tacticId,
    grenadeLineupIds,
    previous,
  }: {
    readonly tacticId: TacticId;
    readonly grenadeLineupIds: ReadonlyArray<GrenadeLineupId>;
    readonly previous: ReadonlyArray<GrenadeLineupId>;
  },
) {
  const removed = Array.difference(previous, grenadeLineupIds);
  const added = Array.difference(grenadeLineupIds, previous);

  for (const grenadeLineupId of removed) {
    yield* operation("Tactics.unlink", () =>
      tx.mutate.tacticGrenadeLineup.delete({ tacticId, grenadeLineupId }),
    );
  }

  for (const grenadeLineupId of added) {
    yield* operation("Tactics.link", () =>
      tx.mutate.tacticGrenadeLineup.insert({ tacticId, grenadeLineupId }),
    );
  }
});
