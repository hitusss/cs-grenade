import type { TacticFields } from "./tactic-form";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";

import { TacticId } from "@cs-grenade/contracts/tactics";
import { mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";
import { SaveTarget } from "./save-target";

export const createOrUpdateTactic = (
  fields: TacticFields,
  target: SaveTarget,
): MutationWorkflow<string> =>
  Effect.fn("Tactics.createOrUpdate")(function* (submit) {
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
      const uuid = yield* newUuid;
      const id = TacticId.make(uuid);
      yield* submit(mutators.tactics.create({ ...changes, id }));

      return id;
    }
  });

export const deleteTactic =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.tactics.delete({ id }));
