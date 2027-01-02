import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect, Option } from "effect";

import { GrenadeLineupId } from "@cs-grenade/contracts/grenade-lineups";
import { mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";

interface EditedGrenadeLineup {
  readonly grenadeLineupId: string;
  readonly expectedVersion: number;
}

export const createOrUpdateGrenadeLineup = (
  draft: GrenadeLineupDraft,
  edited: Option.Option<EditedGrenadeLineup>,
): MutationWorkflow<string> =>
  Effect.fn("GrenadeLineups.createOrUpdate")(function* (submit) {
    if (Option.isSome(edited)) {
      const { grenadeLineupId: id, expectedVersion } = edited.value;
      yield* submit(mutators.grenadeLineups.update({ ...draft, id, expectedVersion }));

      return id;
    } else {
      const uuid = yield* newUuid;
      const id = GrenadeLineupId.make(uuid);
      yield* submit(mutators.grenadeLineups.create({ ...draft, id }));

      return id;
    }
  });

export const deleteGrenadeLineup =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.grenadeLineups.delete({ id }));
