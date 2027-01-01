import type { TacticFields } from "./tactic-form";
import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { TacticId } from "@cs-grenade/contracts/tactics";
import { mutators } from "@cs-grenade/sync";

import { SaveTarget } from "./save-target";

export const createOrUpdateTactic = Effect.fn("Tactics.createOrUpdate")(function* (
  fields: TacticFields,
  { target, submit }: { readonly target: SaveTarget; readonly submit: SubmitMutation },
) {
  const changes = {
    ...fields,
    name: fields.name.trim(),
    description: fields.description.trim() || null,
  };

  if (SaveTarget.guards.Existing(target)) {
    const { tacticId: id, expectedVersion } = target;
    yield* submit(mutators.tactics.update({ ...changes, id, expectedVersion }));

    return id;
  } else {
    const random = yield* SecureRandom.SecureRandom;
    const uuid = yield* random.uuidV4();
    const id = TacticId.make(uuid);
    yield* submit(mutators.tactics.create({ ...changes, id }));

    return id;
  }
}, Effect.provide(SecureRandom.layerWebCrypto));

export const deleteTactic =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.tactics.delete({ id }));
