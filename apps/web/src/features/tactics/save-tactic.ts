import type { TacticFields } from "./tactic-form";
import type { SubmitMutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import { TacticId } from "@cs-grenade/contracts/tactics";
import { mutators } from "@cs-grenade/sync";

import { mutationDefect } from "@/features/sync/mutation";
import { mutationFailureHandlers } from "@/features/sync/mutation-message";
import { submitFailed, SubmitStatus } from "@/lib/submit-status";
import { SaveTarget } from "./save-target";

const createOrUpdateTactic = Effect.fn("Tactics.createOrUpdate")(
  function* (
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
  },
  Effect.provide(SecureRandom.layerWebCrypto),
  Effect.catchDefect(mutationDefect),
);

const Saved = Schema.TaggedStruct("Saved", { tacticId: Schema.String });

export const TacticSaveResult = Schema.toTaggedUnion("_tag")(
  Schema.Union([Saved, SubmitStatus.cases.Failed]),
);
export type TacticSaveResult = typeof TacticSaveResult.Type;

export const submitTactic = (
  fields: TacticFields,
  options: { readonly target: SaveTarget; readonly submit: SubmitMutation },
): Effect.Effect<TacticSaveResult> =>
  createOrUpdateTactic(fields, options).pipe(
    Effect.map((tacticId) => TacticSaveResult.cases.Saved.make({ tacticId })),
    Effect.catchTags(mutationFailureHandlers),
    Effect.catchDefect(() =>
      Effect.succeed(
        submitFailed(
          "Saving the Tactic stopped unexpectedly. Check Tactics for the saved changes before trying again.",
        ),
      ),
    ),
  );
