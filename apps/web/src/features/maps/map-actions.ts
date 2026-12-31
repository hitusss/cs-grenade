import type { MapDraft } from "@cs-grenade/contracts/maps";
import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { MapId } from "@cs-grenade/contracts/maps";
import { mutators } from "@cs-grenade/sync";

export const createMap = Effect.fn("Maps.create")(function* (
  map: MapDraft,
  submit: SubmitMutation,
) {
  const random = yield* SecureRandom.SecureRandom;
  const uuid = yield* random.uuidV4();
  const id = MapId.make(uuid);
  yield* submit(mutators.maps.create({ id, ...map }));

  return id;
}, Effect.provide(SecureRandom.layerWebCrypto));

export const updateMap =
  (
    id: string,
    { changes, expectedVersion }: { readonly changes: MapDraft; readonly expectedVersion: number },
  ): MutationWorkflow =>
  (submit) =>
    submit(mutators.maps.update({ id, expectedVersion, ...changes }));

export const deleteMap =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.maps.delete({ id }));
