import type { MapId } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect } from "effect";

import { operation } from "../database.ts";
import { syncOperation } from "../telemetry-names.ts";

const lockMapSql = "select id from map where id = $1 for key share";

const lockRadarsSql = "select id from radar where map_id = $1 order by id for key share";

export const keepRadarsWhileSaving = Effect.fn(syncOperation("Tactics.keepRadarsWhileSaving"))(
  function* (tx: Transaction<SyncSchema>, mapId: MapId) {
    if (tx.location === "server") {
      yield* operation("Tactics.lockMap", () => tx.dbTransaction.query(lockMapSql, [mapId]));
      yield* operation("Tactics.lockRadars", () => tx.dbTransaction.query(lockRadarsSql, [mapId]));
    }
  },
);
