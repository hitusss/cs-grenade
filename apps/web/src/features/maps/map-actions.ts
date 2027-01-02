import type { MapDraft } from "@cs-grenade/contracts/maps";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";

import { MapId } from "@cs-grenade/contracts/maps";
import { mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";

export const createMap = (draft: MapDraft): MutationWorkflow<MapId> =>
  Effect.fn("Maps.create")(function* (submit) {
    const uuid = yield* newUuid;
    const id = MapId.make(uuid);
    yield* submit(mutators.maps.create({ id, ...draft }));

    return id;
  });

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
