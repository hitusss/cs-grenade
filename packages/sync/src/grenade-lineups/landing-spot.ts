import type { LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Effect, Option, Schema } from "effect";

import { GrenadeLineupId, LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";

import { operation, query } from "../database.ts";
import { lockRow } from "../lock-row.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { RadarMap } from "./radar-map.ts";

const LandingSpotMap = Schema.Struct({ radar: Schema.OptionFromUndefinedOr(RadarMap) });

export const findMapOfLandingSpot = Effect.fn(syncOperation("GrenadeLineups.findMapOfLandingSpot"))(
  function* (tx: Transaction<SyncSchema>, choice: LandingSpotChoice) {
    if (LandingSpotChoice.guards.Existing(choice)) {
      const landingSpot = yield* query("GrenadeLineups.landingSpotMap", {
        schema: Schema.OptionFromUndefinedOr(LandingSpotMap),
        run: () => tx.run(zql.landingSpot.where("id", choice.id).related("radar").one()),
      });
      if (Option.isNone(landingSpot) || Option.isNone(landingSpot.value.radar)) {
        return yield* Effect.fail(
          Rejection.cases.MissingLandingSpot.make({ landingSpotId: choice.id }),
        );
      }

      return landingSpot.value.radar.value.mapId;
    } else {
      yield* rejectExistingId(tx, {
        lookup: zql.landingSpot.where("id", choice.id),
        onConflict: Rejection.cases.DuplicateLandingSpot.make({ landingSpotId: choice.id }),
      });

      const radar = yield* query("GrenadeLineups.radar", {
        schema: Schema.OptionFromUndefinedOr(RadarMap),
        run: () => tx.run(zql.radar.where("id", choice.radarId).one()),
      });
      if (Option.isNone(radar)) {
        return yield* Effect.fail(Rejection.cases.MissingRadar.make({ radarId: choice.radarId }));
      }

      return radar.value.mapId;
    }
  },
);

export const insertNewLandingSpot = Effect.fn(syncOperation("GrenadeLineups.insertNewLandingSpot"))(
  function* ({ tx, now }: MediaUse, choice: LandingSpotChoice) {
    if (LandingSpotChoice.guards.New(choice)) {
      yield* operation("GrenadeLineups.insertLandingSpot", () =>
        tx.mutate.landingSpot.insert({
          id: choice.id,
          radarId: choice.radarId,
          name: choice.name,
          x: choice.x,
          y: choice.y,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
  },
);

export const removeLandingSpotIfUnused = Effect.fn(
  syncOperation("GrenadeLineups.removeLandingSpotIfUnused"),
)(function* ({ tx }: MediaUse, landingSpotId: LandingSpotId) {
  yield* lockRow(tx, { table: "landingSpot", id: landingSpotId });
  const remainingGrenadeLineup = yield* query("GrenadeLineups.remaining", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: GrenadeLineupId })),
    run: () => tx.run(zql.grenadeLineup.where("landingSpotId", landingSpotId).one()),
  });
  if (Option.isNone(remainingGrenadeLineup)) {
    yield* operation("GrenadeLineups.deleteLandingSpot", () =>
      tx.mutate.landingSpot.delete({ id: landingSpotId }),
    );
  }
});
