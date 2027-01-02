import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

export const newUuid = Effect.gen(function* () {
  const random = yield* SecureRandom.SecureRandom;

  return yield* random.uuidV4();
}).pipe(Effect.provide(SecureRandom.layerWebCrypto));
