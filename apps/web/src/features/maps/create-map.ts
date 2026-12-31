import type { SavedMap } from "./save-map";
import type { SubmitMutation } from "@/features/sync/mutation";

import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { MapId } from "@cs-grenade/contracts/maps";
import { mutators } from "@cs-grenade/sync";

export const createMap = Effect.fn("Maps.create")(function* (
  map: SavedMap,
  submit: SubmitMutation,
) {
  const random = yield* SecureRandom.SecureRandom;
  const uuid = yield* random.uuidV4();
  const id = MapId.make(uuid);
  yield* submit(mutators.maps.create({ id, ...map }));

  return id;
}, Effect.provide(SecureRandom.layerWebCrypto));
