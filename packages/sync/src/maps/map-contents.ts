import type { MapId } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect, Schema } from "effect";

import { LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { TacticId } from "@cs-grenade/contracts/tactics";

import { operation, query } from "../database.ts";
import { deleteGrenadeLineupKeepingLandingSpot } from "../grenade-lineups/delete-grenade-lineup.ts";
import { StoredGrenadeLineup } from "../grenade-lineups/stored-grenade-lineup.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { deleteRadar, loadRadars } from "./stored-radars.ts";

export const contentsOfMap = Effect.fn(syncOperation("Maps.contentsOfMap"))(function* (
  tx: Transaction<SyncSchema>,
  mapId: MapId,
) {
  const radars = yield* loadRadars(tx, mapId);
  const landingSpots = yield* query("Maps.landingSpots", {
    schema: Schema.Array(Schema.Struct({ id: LandingSpotId })),
    run: () =>
      tx.run(
        zql.landingSpot.where(
          "radarId",
          "IN",
          Array.map(radars, (radar) => radar.id),
        ),
      ),
  });
  const grenadeLineups = yield* query("Maps.grenadeLineups", {
    schema: Schema.Array(StoredGrenadeLineup),
    run: () =>
      tx.run(
        zql.grenadeLineup.where(
          "landingSpotId",
          "IN",
          Array.map(landingSpots, (landingSpot) => landingSpot.id),
        ),
      ),
  });

  const tactics = yield* query("Maps.tactics", {
    schema: Schema.Array(Schema.Struct({ id: TacticId })),
    run: () => tx.run(zql.tactic.where("mapId", mapId)),
  });

  return { radars, landingSpots, grenadeLineups, tactics };
});

// Postgres cascades to the Radars and their Landing Spots, but Zero's client store needs them deleted too.
export const deleteMapContents = Effect.fn(syncOperation("Maps.deleteMapContents"))(function* (
  use: MediaUse,
  contents: Effect.Success<ReturnType<typeof contentsOfMap>>,
) {
  for (const tactic of contents.tactics) {
    yield* operation("Maps.deleteTactic", () => use.tx.mutate.tactic.delete({ id: tactic.id }));
  }
  for (const grenadeLineup of contents.grenadeLineups) {
    yield* deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
  }
  for (const landingSpot of contents.landingSpots) {
    yield* operation("Maps.deleteLandingSpot", () =>
      use.tx.mutate.landingSpot.delete({ id: landingSpot.id }),
    );
  }
  for (const radar of contents.radars) {
    yield* deleteRadar(use, radar);
  }
});
