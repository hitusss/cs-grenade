import type { Permission } from "@cs-grenade/contracts/access";
import type { MapId, RadarDraft } from "@cs-grenade/contracts/maps";
import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Array, Effect, Option, Schema } from "effect";

import { GrenadeLineupId, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { hasDistinctRadarNames, RadarId } from "@cs-grenade/contracts/maps";

import { readable } from "../access/guards.ts";
import { operation, query } from "../database.ts";
import { lockRow } from "../lock-row.ts";
import { attachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { radarSortOrderOf } from "./radar-order.ts";
import { RadarUse } from "./rejections.ts";
import { deleteRadar, loadRadars } from "./stored-radars.ts";

const rejectDuplicateRadars = Effect.fn(syncOperation("Maps.rejectDuplicateRadars"))(function* ({
  mapId,
  radars,
}: {
  readonly mapId: MapId;
  readonly radars: ReadonlyArray<RadarDraft>;
}) {
  if (new globalThis.Set(Array.map(radars, (radar) => radar.id)).size !== radars.length) {
    return yield* Effect.fail(Rejection.cases.DuplicateRadarIds.make({ mapId }));
  }

  if (!hasDistinctRadarNames(radars)) {
    return yield* Effect.fail(Rejection.cases.DuplicateRadarNames.make({ mapId }));
  }
});

const TacticDrawings = Schema.Struct({
  drawings: Schema.Array(Schema.Struct({ radarId: RadarId })),
});

const permissionToSeeUse = {
  LandingSpot: "grenadeLineup.read",
  ThrowPosition: "grenadeLineup.read",
  Drawing: "tactic.read",
} satisfies globalThis.Record<RadarUse["_tag"], Permission>;

const findRadarUse = Effect.fn(syncOperation("Maps.findRadarUse"))(function* (
  tx: Transaction<SyncSchema>,
  { mapId, radarId }: { readonly mapId: MapId; readonly radarId: RadarId },
) {
  const landingSpot = yield* query("Maps.radarLandingSpot", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: LandingSpotId })),
    run: () => tx.run(zql.landingSpot.where("radarId", radarId).one()),
  });
  if (Option.isSome(landingSpot)) {
    return Option.some(RadarUse.cases.LandingSpot.make({}));
  }

  const grenadeLineup = yield* query("Maps.radarGrenadeLineup", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: GrenadeLineupId })),
    run: () => tx.run(zql.grenadeLineup.where("throwRadarId", radarId).one()),
  });

  if (Option.isSome(grenadeLineup)) {
    return Option.some(RadarUse.cases.ThrowPosition.make({}));
  }

  const tactics = yield* query("Maps.radarDrawings", {
    schema: Schema.Array(TacticDrawings),
    run: () => tx.run(zql.tactic.where("mapId", mapId)),
  });
  const hasDrawing = Array.some(tactics, ({ drawings }) =>
    Array.some(drawings, (drawing) => drawing.radarId === radarId),
  );

  return hasDrawing ? Option.some(RadarUse.cases.Drawing.make({})) : Option.none();
});

export const saveRadars = Effect.fn(syncOperation("Maps.saveRadars"))(function* (
  use: MediaUse,
  {
    mapId,
    radarsUppermostFirst,
  }: { readonly mapId: MapId; readonly radarsUppermostFirst: ReadonlyArray<RadarDraft> },
) {
  const { tx, now } = use;
  yield* rejectDuplicateRadars({ mapId, radars: radarsUppermostFirst });

  yield* rejectExistingId(tx, {
    lookup: zql.radar
      .where(
        "id",
        "IN",
        Array.map(radarsUppermostFirst, (radar) => radar.id),
      )
      .where("mapId", "!=", mapId),
    onConflict: Rejection.cases.RadarOnAnotherMap.make({ mapId }),
  });

  const current = yield* loadRadars(tx, mapId);

  for (const radar of current) {
    if (!Array.some(radarsUppermostFirst, (next) => next.id === radar.id)) {
      yield* lockRow(tx, { table: "radar", id: radar.id });
      const inUse = yield* findRadarUse(tx, { mapId, radarId: radar.id });
      if (Option.isSome<RadarUse>(inUse)) {
        return yield* Effect.fail(
          Rejection.cases.RadarInUse.make({
            mapId,
            radarId: radar.id,
            name: radar.name,
            ...(readable(use.ctx, permissionToSeeUse[inUse.value._tag])
              ? { use: inUse.value }
              : {}),
          }),
        );
      }

      yield* deleteRadar(use, radar);
    }
  }
  for (const [floorsAbove, radar] of radarsUppermostFirst.entries()) {
    const nextSortOrder = radarSortOrderOf(floorsAbove);
    const { id, name, imageMediaId } = radar;
    const nextRadar = { id, name, imageMediaId, sortOrder: nextSortOrder, updatedAt: now };
    const existingRadar = Array.findFirst(current, (candidate) => candidate.id === id);
    if (Option.isNone(existingRadar)) {
      yield* attachMedia(use, { mediaId: radar.imageMediaId, kind: "radar" });
      yield* operation("Maps.insertRadar", () => tx.mutate.radar.insert({ ...nextRadar, mapId }));
    } else if (
      existingRadar.value.name !== radar.name ||
      existingRadar.value.imageMediaId !== radar.imageMediaId ||
      existingRadar.value.sortOrder !== nextSortOrder
    ) {
      yield* replaceMedia(use, {
        current: existingRadar.value.imageMediaId,
        next: radar.imageMediaId,
        kind: "radar",
      });
      yield* operation("Maps.updateRadar", () => tx.mutate.radar.update(nextRadar));
    }
  }
});
