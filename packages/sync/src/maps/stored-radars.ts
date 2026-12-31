import type { MapId } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Effect, Schema } from "effect";

import { RadarDraft } from "@cs-grenade/contracts/maps";

import { operation, query } from "../database.ts";
import { detachMedia } from "../media/attach.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

const StoredRadar = Schema.Struct({ ...RadarDraft.fields, sortOrder: Schema.Int });

export const loadRadars = Effect.fn(syncOperation("Maps.loadRadars"))(function* (
  tx: Transaction<SyncSchema>,
  mapId: MapId,
) {
  return yield* query("Maps.radars", {
    schema: Schema.Array(StoredRadar),
    run: () => tx.run(zql.radar.where("mapId", mapId)),
  });
});

export const deleteRadar = Effect.fn(syncOperation("Maps.deleteRadar"))(function* (
  use: MediaUse,
  radar: RadarDraft,
) {
  yield* operation("Maps.deleteRadarRow", () => use.tx.mutate.radar.delete({ id: radar.id }));
  yield* detachMedia(use, radar.imageMediaId);
});
