import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect, Option } from "effect";
import { SecureRandom } from "effect/crypto";

import { mutators } from "@cs-grenade/sync";

export interface EditedGrenadeLineup {
  readonly grenadeLineupId: string;
  readonly expectedVersion: number;
}

export const createOrUpdateGrenadeLineup = Effect.fn("GrenadeLineups.createOrUpdate")(function* (
  draft: GrenadeLineupDraft,
  {
    edited,
    submit,
  }: { readonly edited: Option.Option<EditedGrenadeLineup>; readonly submit: SubmitMutation },
) {
  if (Option.isSome(edited)) {
    const { grenadeLineupId: id, expectedVersion } = edited.value;
    yield* submit(mutators.grenadeLineups.update({ ...draft, id, expectedVersion }));

    return id;
  } else {
    const random = yield* SecureRandom.SecureRandom;
    const id = yield* random.uuidV4();
    yield* submit(mutators.grenadeLineups.create({ ...draft, id }));

    return id;
  }
}, Effect.provide(SecureRandom.layerWebCrypto));

export const deleteGrenadeLineup =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.grenadeLineups.delete({ id }));
