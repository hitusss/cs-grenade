import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";

export const createGrenadeLineup = (draft: GrenadeLineupDraft): MutationWorkflow<GrenadeLineupId> =>
  Effect.fn("GrenadeLineups.create")(function* (submit) {
    const uuid = yield* newUuid;
    const id = GrenadeLineupId.make(uuid);
    yield* submit(mutators.grenadeLineups.create({ ...draft, id }));

    return id;
  });

export const updateGrenadeLineup =
  (
    id: string,
    {
      changes,
      expectedVersion,
    }: { readonly changes: GrenadeLineupDraft; readonly expectedVersion: number },
  ): MutationWorkflow =>
  (submit) =>
    submit(mutators.grenadeLineups.update({ ...changes, id, expectedVersion }));

export const deleteGrenadeLineup =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.grenadeLineups.delete({ id }));
