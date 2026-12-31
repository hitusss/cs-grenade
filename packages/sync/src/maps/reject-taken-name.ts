import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect, Schema } from "effect";

import { MapId, MapName } from "@cs-grenade/contracts/maps";

import { query } from "../database.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";

export const rejectTakenName = Effect.fn(syncOperation("Maps.rejectTakenName"))(function* (
  tx: Transaction<SyncSchema>,
  { name, mapId }: { readonly name: string; readonly mapId: MapId },
) {
  const maps = yield* query("Maps.names", {
    schema: Schema.Array(Schema.Struct({ id: MapId, name: MapName })),
    run: () => tx.run(zql.map),
  });
  if (
    Array.some(maps, (map) => map.id !== mapId && map.name.toLowerCase() === name.toLowerCase())
  ) {
    return yield* Effect.fail(Rejection.cases.MapNameTaken.make({ mapId, name }));
  }
});
