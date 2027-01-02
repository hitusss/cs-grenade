import type { TacticDraft } from "@cs-grenade/contracts/tactics";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";

import { TacticId } from "@cs-grenade/contracts/tactics";
import { mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";

export const createTactic = (draft: typeof TacticDraft.Encoded): MutationWorkflow<TacticId> =>
  Effect.fn("Tactics.create")(function* (submit) {
    const uuid = yield* newUuid;
    const id = TacticId.make(uuid);
    yield* submit(mutators.tactics.create({ ...draft, id }));

    return id;
  });

export const updateTactic =
  (
    id: string,
    {
      changes,
      expectedVersion,
    }: { readonly changes: typeof TacticDraft.Encoded; readonly expectedVersion: number },
  ): MutationWorkflow =>
  (submit) =>
    submit(mutators.tactics.update({ ...changes, id, expectedVersion }));

export const deleteTactic =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.tactics.delete({ id }));
