import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

import { Clock, Effect, Schema } from "effect";

import { GrenadeLineupId, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { MapId, MapName, Radars, RadarDraft, type RadarId } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { can } from "../access/access.ts";
import { defineWorkflow } from "../define.ts";
import { operation, query, reject } from "../errors.ts";
import {
  canChangeGrenadeLineup,
  deleteGrenadeLineupKeepingLandingSpot,
  StoredGrenadeLineup,
} from "../grenade-lineups/mutators.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";
import { radarSortOrder } from "./radar-order.ts";

const StoredMap = Schema.Struct({ id: MapId, name: MapName, logoMediaId: MediaId });
const StoredRadar = Schema.Struct({ ...RadarDraft.fields, sortOrder: Schema.Int });
const StoredLandingSpot = Schema.Struct({ id: LandingSpotId });
const CreateMap = Schema.Struct({ ...StoredMap.fields, radars: Radars });
const UpdateMap = Schema.Struct({
  id: MapId,
  name: Schema.optionalKey(MapName),
  logoMediaId: Schema.optionalKey(MediaId),
  radars: Schema.optionalKey(Radars),
});
const DeleteMap = Schema.Struct({ id: MapId });

const rejectTakenName = Effect.fn("Maps.rejectTakenName")(function* (
  tx: Transaction<SyncSchema>,
  name: string,
  mapId: MapId,
) {
  const maps = yield* query(
    "Maps.names",
    Schema.Array(Schema.Struct({ id: MapId, name: MapName })),
    () => tx.run(zql.map),
  );
  if (
    maps.some(
      (map) => map.id !== mapId && map.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  ) {
    return yield* reject(`A Map named ${name} already exists.`);
  }
});

const rejectDuplicateRadars = Effect.fn("Maps.rejectDuplicateRadars")(function* (
  radars: ReadonlyArray<RadarDraft>,
) {
  if (new Set(radars.map((radar) => radar.id)).size !== radars.length) {
    return yield* reject("Each Radar needs its own id.");
  }
  if (new Set(radars.map((radar) => radar.name.toLocaleLowerCase())).size !== radars.length) {
    return yield* reject("Each Radar of a Map needs a different name.");
  }
});

const radarHasGrenadeLineups = Effect.fn("Maps.radarHasGrenadeLineups")(function* (
  tx: Transaction<SyncSchema>,
  radarId: RadarId,
) {
  const spot = yield* query("Maps.radarLandingSpot", Schema.UndefinedOr(StoredLandingSpot), () =>
    tx.run(zql.landingSpot.where("radarId", radarId).one()),
  );
  if (spot !== undefined) return true;
  const lineup = yield* query(
    "Maps.radarGrenadeLineup",
    Schema.UndefinedOr(Schema.Struct({ id: GrenadeLineupId })),
    () => tx.run(zql.grenadeLineup.where("throwRadarId", radarId).one()),
  );
  return lineup !== undefined;
});

const loadRadars = Effect.fn("Maps.loadRadars")(function* (
  tx: Transaction<SyncSchema>,
  mapId: MapId,
) {
  return yield* query("Maps.radars", Schema.Array(StoredRadar), () =>
    tx.run(zql.radar.where("mapId", mapId)),
  );
});

const deleteRadar = Effect.fn("Maps.deleteRadar")(function* (use: MediaUse, radar: RadarDraft) {
  yield* operation("Maps.deleteRadarRow", () => use.tx.mutate.radar.delete({ id: radar.id }));
  yield* detachMedia(use, radar.imageMediaId);
});

const saveRadars = Effect.fn("Maps.saveRadars")(function* (
  use: MediaUse,
  mapId: MapId,
  radarsUppermostFirst: ReadonlyArray<RadarDraft>,
) {
  const { tx, now } = use;
  yield* rejectDuplicateRadars(radarsUppermostFirst);
  yield* rejectExistingId(
    tx,
    zql.radar
      .where(
        "id",
        "IN",
        radarsUppermostFirst.map((radar) => radar.id),
      )
      .where("mapId", "!=", mapId),
    "A Radar with this id already belongs to another Map.",
  );
  const current = yield* loadRadars(tx, mapId);
  for (const radar of current) {
    if (!radarsUppermostFirst.some((next) => next.id === radar.id)) {
      if (yield* radarHasGrenadeLineups(tx, radar.id)) {
        return yield* reject(`The Radar ${radar.name} has Grenade Lineups. Delete them first.`);
      }
      yield* deleteRadar(use, radar);
    }
  }
  for (const [floorsAbove, radar] of radarsUppermostFirst.entries()) {
    const sortOrder = radarSortOrder(floorsAbove);
    const { id, name, imageMediaId } = radar;
    const values = { id, name, imageMediaId, sortOrder, updatedAt: now };
    const kept = current.find((candidate) => candidate.id === id);
    if (kept === undefined) {
      yield* attachMedia(use, radar.imageMediaId, "radar");
      yield* operation("Maps.insertRadar", () => tx.mutate.radar.insert({ ...values, mapId }));
    } else if (
      kept.name !== radar.name ||
      kept.imageMediaId !== radar.imageMediaId ||
      kept.sortOrder !== sortOrder
    ) {
      yield* replaceMedia(use, kept.imageMediaId, radar.imageMediaId, "radar");
      yield* operation("Maps.updateRadar", () => tx.mutate.radar.update(values));
    }
  }
});

const contentsOfMap = Effect.fn("Maps.contentsOfMap")(function* (
  tx: Transaction<SyncSchema>,
  mapId: MapId,
) {
  const radars = yield* loadRadars(tx, mapId);
  const landingSpots = yield* query("Maps.landingSpots", Schema.Array(StoredLandingSpot), () =>
    tx.run(
      zql.landingSpot.where(
        "radarId",
        "IN",
        radars.map((radar) => radar.id),
      ),
    ),
  );
  const grenadeLineups = yield* query(
    "Maps.grenadeLineups",
    Schema.Array(StoredGrenadeLineup),
    () =>
      tx.run(
        zql.grenadeLineup.where(
          "landingSpotId",
          "IN",
          landingSpots.map((landingSpot) => landingSpot.id),
        ),
      ),
  );
  return { radars, landingSpots, grenadeLineups };
});

// Postgres cascades to the Radars and what's on them, but Zero's client store needs them deleted too.
const deleteMapContents = Effect.fn("Maps.deleteMapContents")(function* (
  use: MediaUse,
  contents: Effect.Success<ReturnType<typeof contentsOfMap>>,
) {
  for (const grenadeLineup of contents.grenadeLineups) {
    yield* deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
  }
  for (const landingSpot of contents.landingSpots) {
    yield* operation("Maps.deleteLandingSpot", () =>
      use.tx.mutate.landingSpot.delete({ id: landingSpot.id }),
    );
  }
  for (const radar of contents.radars) yield* deleteRadar(use, radar);
});

export const mapMutators = {
  create: defineWorkflow("Maps.create", CreateMap, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "map.create")) {
      return yield* reject("You can't create Maps.");
    }
    yield* rejectExistingId(
      tx,
      zql.map.where("id", args.id).one(),
      "A Map with this id already exists.",
    );
    yield* rejectTakenName(tx, args.name, args.id);
    const now = yield* Clock.currentTimeMillis;
    const use = { tx, ctx, now };
    yield* attachMedia(use, args.logoMediaId, "mapLogo");
    yield* operation("Maps.insert", () =>
      tx.mutate.map.insert({
        id: args.id,
        name: args.name,
        logoMediaId: args.logoMediaId,
        createdAt: now,
        updatedAt: now,
      }),
    );
    yield* saveRadars(use, args.id, args.radars);
  }),
  update: defineWorkflow("Maps.update", UpdateMap, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "map.update")) {
      return yield* reject("You can't edit Maps.");
    }
    const map = yield* query("Maps.lookup", Schema.UndefinedOr(StoredMap), () =>
      tx.run(zql.map.where("id", args.id).one()),
    );
    if (map === undefined) return yield* reject("That Map no longer exists.");
    if (args.name !== undefined) yield* rejectTakenName(tx, args.name, map.id);
    const now = yield* Clock.currentTimeMillis;
    const use = { tx, ctx, now };
    if (args.logoMediaId !== undefined) {
      yield* replaceMedia(use, map.logoMediaId, args.logoMediaId, "mapLogo");
    }
    if (args.name !== undefined || args.logoMediaId !== undefined) {
      yield* operation("Maps.updateRow", () =>
        tx.mutate.map.update({
          id: map.id,
          updatedAt: now,
          ...(args.name === undefined ? {} : { name: args.name }),
          ...(args.logoMediaId === undefined ? {} : { logoMediaId: args.logoMediaId }),
        }),
      );
    }
    if (args.radars !== undefined) yield* saveRadars(use, map.id, args.radars);
  }),
  delete: defineWorkflow("Maps.delete", DeleteMap, function* ({ tx, ctx, args }) {
    if (ctx.location === "server" && !can(ctx.access, "map.delete")) {
      return yield* reject("You can't delete Maps.");
    }
    const map = yield* query("Maps.lookup", Schema.UndefinedOr(StoredMap), () =>
      tx.run(zql.map.where("id", args.id).one()),
    );
    if (map === undefined) return;
    const contents = yield* contentsOfMap(tx, map.id);
    if (
      ctx.location === "server" &&
      contents.grenadeLineups.some(
        (grenadeLineup) =>
          !canChangeGrenadeLineup(ctx.access, grenadeLineup, "grenadeLineup.delete"),
      )
    ) {
      return yield* reject(`${map.name} has Grenade Lineups you can't delete.`);
    }
    const use = { tx, ctx, now: yield* Clock.currentTimeMillis };
    yield* deleteMapContents(use, contents);
    yield* operation("Maps.deleteRow", () => tx.mutate.map.delete({ id: map.id }));
    yield* detachMedia(use, map.logoMediaId);
  }),
};
