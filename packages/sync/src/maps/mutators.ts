import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Array, Option, Clock, Effect, Schema } from "effect";

import { GrenadeLineupId, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import {
  hasDistinctRadarNames,
  MapId,
  MapName,
  Radars,
  RadarDraft,
  type RadarId,
} from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";
import { TacticId } from "@cs-grenade/contracts/tactics";

import { can } from "../access/access.ts";
import { readable } from "../access/guards.ts";
import { operation, query } from "../database.ts";
import { defineWorkflow } from "../define.ts";
import {
  deleteGrenadeLineupKeepingLandingSpot,
  StoredGrenadeLineup,
} from "../grenade-lineups/mutators.ts";
import { lockRow } from "../lock-row.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { rejectStaleVersion } from "../reject-stale-version.ts";
import { Rejection } from "../rejection.ts";
import { zql } from "../schema.ts";
import { syncOperation } from "../telemetry-names.ts";
import { initialVersion } from "../version.ts";
import { deleteMapOnServer } from "./delete-map.ts";
import { radarSortOrder } from "./radar-order.ts";
import { RadarUse } from "./rejections.ts";

const StoredMap = Schema.Struct({ id: MapId, name: MapName, logoMediaId: MediaId });
const VersionedMap = Schema.Struct({ ...StoredMap.fields, version: Schema.Int });
const StoredRadar = Schema.Struct({ ...RadarDraft.fields, sortOrder: Schema.Int });
const StoredLandingSpot = Schema.Struct({ id: LandingSpotId });
const CreateMap = Schema.Struct({ ...StoredMap.fields, radars: Radars });

const UpdateMap = Schema.Struct({
  id: MapId,
  expectedVersion: Schema.Int,
  name: Schema.optionalKey(MapName),
  logoMediaId: Schema.optionalKey(MediaId),
  radars: Schema.optionalKey(Radars),
});

const DeleteMap = Schema.Struct({ id: MapId });

const findStoredMap = (tx: Transaction<SyncSchema>, mapId: MapId) =>
  query("Maps.lookup", {
    schema: Schema.OptionFromUndefinedOr(VersionedMap),
    run: () => tx.run(zql.map.where("id", mapId).one()),
  });

const rejectTakenName = Effect.fn(syncOperation("Maps.rejectTakenName"))(function* (
  tx: Transaction<SyncSchema>,
  { name, mapId }: { readonly name: string; readonly mapId: MapId },
) {
  const maps = yield* query("Maps.names", {
    schema: Schema.Array(Schema.Struct({ id: MapId, name: MapName })),
    run: () => tx.run(zql.map),
  });
  if (
    Array.some(
      maps,
      (map) => map.id !== mapId && map.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  ) {
    return yield* Effect.fail(Rejection.cases.MapNameTaken.make({ mapId, name }));
  }
});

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

const findRadarUse = Effect.fn(syncOperation("Maps.radarHasGrenadeLineups"))(function* (
  tx: Transaction<SyncSchema>,
  radarId: RadarId,
) {
  const landingSpot = yield* query("Maps.radarLandingSpot", {
    schema: Schema.OptionFromUndefinedOr(StoredLandingSpot),
    run: () => tx.run(zql.landingSpot.where("radarId", radarId).one()),
  });
  if (Option.isSome(landingSpot)) {
    return Option.some(RadarUse.cases.LandingSpot.make({}));
  }

  const grenadeLineup = yield* query("Maps.radarGrenadeLineup", {
    schema: Schema.OptionFromUndefinedOr(Schema.Struct({ id: GrenadeLineupId })),
    run: () => tx.run(zql.grenadeLineup.where("throwRadarId", radarId).one()),
  });

  return Option.map(grenadeLineup, () => RadarUse.cases.ThrowPosition.make({}));
});

const loadRadars = Effect.fn(syncOperation("Maps.loadRadars"))(function* (
  tx: Transaction<SyncSchema>,
  mapId: MapId,
) {
  return yield* query("Maps.radars", {
    schema: Schema.Array(StoredRadar),
    run: () => tx.run(zql.radar.where("mapId", mapId)),
  });
});

const deleteRadar = Effect.fn(syncOperation("Maps.deleteRadar"))(function* (
  use: MediaUse,
  radar: RadarDraft,
) {
  yield* operation("Maps.deleteRadarRow", () => use.tx.mutate.radar.delete({ id: radar.id }));
  yield* detachMedia(use, radar.imageMediaId);
});

const saveRadars = Effect.fn(syncOperation("Maps.saveRadars"))(function* (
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
      const inUse = yield* findRadarUse(tx, radar.id);
      if (Option.isSome<RadarUse>(inUse)) {
        return yield* Effect.fail(
          Rejection.cases.RadarInUse.make({
            mapId,
            radarId: radar.id,
            name: radar.name,
            ...(readable(use.ctx, "grenadeLineup.read") ? { use: inUse.value } : {}),
          }),
        );
      }

      yield* deleteRadar(use, radar);
    }
  }
  for (const [floorsAbove, radar] of radarsUppermostFirst.entries()) {
    const nextSortOrder = radarSortOrder(floorsAbove);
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

const contentsOfMap = Effect.fn(syncOperation("Maps.contentsOfMap"))(function* (
  tx: Transaction<SyncSchema>,
  mapId: MapId,
) {
  const radars = yield* loadRadars(tx, mapId);
  const landingSpots = yield* query("Maps.landingSpots", {
    schema: Schema.Array(StoredLandingSpot),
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
const deleteMapContents = Effect.fn(syncOperation("Maps.deleteMapContents"))(function* (
  use: MediaUse,
  contents: Effect.Success<ReturnType<typeof contentsOfMap>>,
) {
  for (const tactic of contents.tactics) {
    yield* operation("Tactics.deleteRow", () => use.tx.mutate.tactic.delete({ id: tactic.id }));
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

export const mapMutators = {
  create: defineWorkflow("Maps.create", {
    schema: CreateMap,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "map.create")) {
        return yield* Effect.fail(Rejection.cases.CannotCreateMap.make({ mapId: args.id }));
      }

      yield* rejectExistingId(tx, {
        lookup: zql.map.where("id", args.id).one(),
        onConflict: Rejection.cases.DuplicateMap.make({ mapId: args.id }),
      });

      yield* rejectTakenName(tx, { name: args.name, mapId: args.id });
      const now = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now };
      yield* attachMedia(use, { mediaId: args.logoMediaId, kind: "mapLogo" });

      yield* operation("Maps.insert", () =>
        tx.mutate.map.insert({
          id: args.id,
          name: args.name,
          logoMediaId: args.logoMediaId,
          version: initialVersion,
          createdAt: now,
          updatedAt: now,
        }),
      );
      yield* saveRadars(use, { mapId: args.id, radarsUppermostFirst: args.radars });
    },
  }),
  update: defineWorkflow("Maps.update", {
    schema: UpdateMap,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server" && !can(ctx.access, "map.update")) {
        return yield* Effect.fail(Rejection.cases.CannotEditMap.make({ mapId: args.id }));
      }

      const storedMap = yield* findStoredMap(tx, args.id);
      if (Option.isNone(storedMap)) {
        return yield* Effect.fail(Rejection.cases.MissingMap.make({ mapId: args.id }));
      }

      const map = storedMap.value;
      yield* rejectStaleVersion(tx, {
        table: "map",
        id: map.id,
        currentVersion: map.version,
        expectedVersion: args.expectedVersion,
        onStale: Rejection.cases.StaleMap.make({ mapId: map.id }),
      });

      if (args.name !== undefined) {
        yield* rejectTakenName(tx, { name: args.name, mapId: map.id });
      }
      const nextUpdatedAt = yield* Clock.currentTimeMillis;
      const use = { tx, ctx, now: nextUpdatedAt };
      if (args.logoMediaId !== undefined) {
        yield* replaceMedia(use, {
          current: map.logoMediaId,
          next: args.logoMediaId,
          kind: "mapLogo",
        });
      }
      yield* operation("Maps.updateRow", () =>
        tx.mutate.map.update({
          id: map.id,
          version: args.expectedVersion + 1,
          updatedAt: nextUpdatedAt,
          ...(args.name === undefined ? {} : { name: args.name }),
          ...(args.logoMediaId === undefined ? {} : { logoMediaId: args.logoMediaId }),
        }),
      );
      if (args.radars !== undefined) {
        yield* saveRadars(use, { mapId: map.id, radarsUppermostFirst: args.radars });
      }
    },
  }),
  delete: defineWorkflow("Maps.delete", {
    schema: DeleteMap,
    body: function* ({ tx, ctx, args }) {
      if (ctx.location === "server") {
        yield* deleteMapOnServer(tx, { access: ctx.access, id: args.id });
      } else {
        const storedMap = yield* findStoredMap(tx, args.id);
        if (Option.isNone(storedMap)) {
          return;
        }

        const map = storedMap.value;
        const contents = yield* contentsOfMap(tx, map.id);
        const now = yield* Clock.currentTimeMillis;
        const use = { tx, ctx, now };
        yield* deleteMapContents(use, contents);

        yield* operation("Maps.deleteRow", () => tx.mutate.map.delete({ id: map.id }));
        yield* detachMedia(use, map.logoMediaId);
      }
    },
  }),
};
