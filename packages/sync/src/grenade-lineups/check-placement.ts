import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect, Option, Schema } from "effect";

import { query } from "../database.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { findMapOfLandingSpot } from "./landing-spot.ts";
import { RadarMap } from "./radar-map.ts";

export const checkPlacement = Effect.fn(syncOperation("GrenadeLineups.checkPlacement"))(function* (
  tx: Transaction<SyncSchema>,
  { landingSpot, throwPosition }: Pick<GrenadeLineupDraft, "landingSpot" | "throwPosition">,
) {
  const landingSpotId = landingSpot.id;
  const throwRadarId = throwPosition.radarId;
  const mapId = yield* findMapOfLandingSpot(tx, landingSpot);

  const throwRadar = yield* query("GrenadeLineups.throwRadar", {
    schema: Schema.OptionFromUndefinedOr(RadarMap),
    run: () => tx.run(zql.radar.where("id", throwRadarId).one()),
  });
  if (Option.isNone(throwRadar)) {
    return yield* Effect.fail(Rejection.cases.MissingThrowRadar.make({ throwRadarId }));
  }

  if (mapId !== throwRadar.value.mapId) {
    return yield* Effect.fail(
      Rejection.cases.ThrowOnAnotherMap.make({ landingSpotId, throwRadarId }),
    );
  }

  return mapId;
});
