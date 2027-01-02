import type { NextSave } from "./save-target";
import type { TacticFields } from "./tactic-form";
import type { Mutation, MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";

import { SaveTarget } from "./save-target";
import { createTactic, updateTactic } from "./tactic-actions";
import { tacticDraftOf } from "./tactic-form";

export const saveTactic = (
  fields: TacticFields,
  {
    nextSave: { mapId, target },
    mutate,
    onCreated,
  }: {
    readonly nextSave: NextSave;
    readonly mutate: <A>(workflow: MutationWorkflow<A>) => Mutation<A>;
    readonly onCreated: (tacticId: string) => Effect.Effect<void>;
  },
): Mutation => {
  const draft = tacticDraftOf(fields, mapId);

  return SaveTarget.match(target, {
    New: () => Effect.flatMap(mutate(createTactic(draft)), onCreated),
    Existing: ({ tacticId, expectedVersion }) =>
      mutate(updateTactic(tacticId, { changes: draft, expectedVersion })),
  });
};
