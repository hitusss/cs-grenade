import type { SavedTactic, TacticDraft } from "./tactic-draft";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Option } from "effect";
import { SecureRandom } from "effect/crypto";

import { mutationDefect } from "@/features/sync/mutation";

export const saveTactic = Effect.fn("Tactics.save")(
  function* (
    {
      existingId,
      mapId,
      draft,
    }: {
      readonly existingId: Option.Option<string>;
      readonly mapId: string;
      readonly draft: TacticDraft;
    },
    submit: (tactic: SavedTactic) => Mutation,
  ) {
    const random = yield* SecureRandom.SecureRandom;
    const id = Option.isSome(existingId) ? existingId.value : yield* random.uuidV4();

    yield* submit({
      id,
      mapId,
      name: draft.name.trim(),
      side: draft.side,
      description: draft.description,
      drawings: draft.drawings,
      grenadeLineupIds: draft.grenadeLineupIds,
    });

    return id;
  },
  Effect.provide(SecureRandom.layerWebCrypto),
  Effect.catchDefect(mutationDefect),
);
