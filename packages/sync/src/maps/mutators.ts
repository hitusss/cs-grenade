import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { GrenadeLineup, LandingSpot, Radar, SyncSchema } from "../schema.ts";

import * as Schema from "effect/Schema";

import { MapName, Radars, type RadarDraft } from "@cs-grenade/contracts/maps";
import { MediaId } from "@cs-grenade/contracts/media";

import { can } from "../access/access.ts";
import { defineMutator } from "../define.ts";
import { reject } from "../errors.ts";
import {
  canChangeGrenadeLineup,
  deleteGrenadeLineupKeepingLandingSpot,
} from "../grenade-lineups/mutators.ts";
import { attachMedia, detachMedia, replaceMedia } from "../media/attach.ts";
import { rejectExistingId } from "../reject-existing-id.ts";
import { zql } from "../schema.ts";
import { radarSortOrder } from "./radar-order.ts";

const MapId = Schema.String.check(Schema.isNonEmpty()).pipe(Schema.brand("MapId"));

const CreateMap = Schema.Struct({
  id: MapId,
  name: MapName,
  logoMediaId: MediaId,
  radars: Radars,
});

const UpdateMap = Schema.Struct({
  id: MapId,
  name: Schema.optionalKey(MapName),
  logoMediaId: Schema.optionalKey(MediaId),
  radars: Schema.optionalKey(Radars),
});

const DeleteMap = Schema.Struct({ id: MapId });

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

const rejectTakenName = async (tx: Transaction<SyncSchema>, name: string, mapId: string) => {
  const maps = await tx.run(zql.map);
  if (maps.some((map) => map.id !== mapId && sameName(map.name, name))) {
    reject(`A Map named ${name} already exists.`);
  }
};

const rejectDuplicateRadars = (radars: ReadonlyArray<RadarDraft>) => {
  if (new Set(radars.map((radar) => radar.id)).size !== radars.length) {
    reject("Each Radar needs its own id.");
  }
  if (new Set(radars.map((radar) => radar.name.toLocaleLowerCase())).size !== radars.length) {
    reject("Each Radar of a Map needs a different name.");
  }
};

const radarHasGrenadeLineups = async (tx: Transaction<SyncSchema>, radarId: string) =>
  (await tx.run(zql.landingSpot.where("radarId", radarId).one())) !== undefined ||
  (await tx.run(zql.grenadeLineup.where("throwRadarId", radarId).one())) !== undefined;

const saveRadars = async (
  use: MediaUse,
  mapId: string,
  radarsUppermostFirst: ReadonlyArray<RadarDraft>,
) => {
  const { tx, now } = use;
  rejectDuplicateRadars(radarsUppermostFirst);
  await rejectExistingId(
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
  const current = await tx.run(zql.radar.where("mapId", mapId));
  for (const radar of current) {
    if (!radarsUppermostFirst.some((next) => next.id === radar.id)) {
      if (await radarHasGrenadeLineups(tx, radar.id)) {
        reject(`The Radar ${radar.name} has Grenade Lineups. Delete them first.`);
      }
      await tx.mutate.radar.delete({ id: radar.id });
      await detachMedia(use, radar.imageMediaId);
    }
  }
  for (const [floorsAbove, radar] of radarsUppermostFirst.entries()) {
    const sortOrder = radarSortOrder(floorsAbove);
    const kept = current.find((candidate) => candidate.id === radar.id);
    if (kept === undefined) {
      await attachMedia(use, radar.imageMediaId, "radar");
      await tx.mutate.radar.insert({ ...radar, mapId, sortOrder, updatedAt: now });
    } else if (
      kept.name !== radar.name ||
      kept.imageMediaId !== radar.imageMediaId ||
      kept.sortOrder !== sortOrder
    ) {
      await replaceMedia(use, kept.imageMediaId, radar.imageMediaId, "radar");
      await tx.mutate.radar.update({ ...radar, sortOrder, updatedAt: now });
    }
  }
};

interface MapContents {
  readonly radars: ReadonlyArray<Radar>;
  readonly landingSpots: ReadonlyArray<LandingSpot>;
  readonly grenadeLineups: ReadonlyArray<GrenadeLineup>;
}

const contentsOfMap = async (tx: Transaction<SyncSchema>, mapId: string): Promise<MapContents> => {
  const radars = await tx.run(zql.radar.where("mapId", mapId));
  const landingSpots = await tx.run(
    zql.landingSpot.where(
      "radarId",
      "IN",
      radars.map((radar) => radar.id),
    ),
  );
  const grenadeLineups = await tx.run(
    zql.grenadeLineup.where(
      "landingSpotId",
      "IN",
      landingSpots.map((landingSpot) => landingSpot.id),
    ),
  );
  return { radars, landingSpots, grenadeLineups };
};

const deleteRadarsNothingIsThrownFrom = async (use: MediaUse, radars: ReadonlyArray<Radar>) => {
  for (const radar of radars) {
    await use.tx.mutate.radar.delete({ id: radar.id });
    await detachMedia(use, radar.imageMediaId);
  }
};

// Postgres cascades to the Radars and what's on them, but Zero's client store needs
// them deleted too.
const deleteMapContents = async (use: MediaUse, contents: MapContents) => {
  for (const grenadeLineup of contents.grenadeLineups) {
    await deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
  }
  for (const landingSpot of contents.landingSpots) {
    await use.tx.mutate.landingSpot.delete({ id: landingSpot.id });
  }
  await deleteRadarsNothingIsThrownFrom(use, contents.radars);
};

export const mapMutators = {
  create: defineMutator(Schema.toStandardSchemaV1(CreateMap), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "map.create")) {
      reject("You can't create Maps.");
    }
    await rejectExistingId(
      tx,
      zql.map.where("id", args.id).one(),
      "A Map with this id already exists.",
    );
    await rejectTakenName(tx, args.name, args.id);
    const now = Date.now();
    const use = { tx, ctx, now };
    await attachMedia(use, args.logoMediaId, "mapLogo");
    await tx.mutate.map.insert({
      id: args.id,
      name: args.name,
      logoMediaId: args.logoMediaId,
      createdAt: now,
      updatedAt: now,
    });
    await saveRadars(use, args.id, args.radars);
  }),
  update: defineMutator(Schema.toStandardSchemaV1(UpdateMap), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "map.update")) {
      reject("You can't edit Maps.");
    }
    const map = await tx.run(zql.map.where("id", args.id).one());
    if (map === undefined) return reject("That Map no longer exists.");
    if (args.name !== undefined) await rejectTakenName(tx, args.name, map.id);
    const now = Date.now();
    const use = { tx, ctx, now };
    if (args.logoMediaId !== undefined) {
      await replaceMedia(use, map.logoMediaId, args.logoMediaId, "mapLogo");
    }
    if (args.name !== undefined || args.logoMediaId !== undefined) {
      await tx.mutate.map.update({
        id: map.id,
        updatedAt: now,
        ...(args.name === undefined ? {} : { name: args.name }),
        ...(args.logoMediaId === undefined ? {} : { logoMediaId: args.logoMediaId }),
      });
    }
    if (args.radars !== undefined) await saveRadars(use, map.id, args.radars);
  }),
  delete: defineMutator(Schema.toStandardSchemaV1(DeleteMap), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "map.delete")) {
      reject("You can't delete Maps.");
    }
    const map = await tx.run(zql.map.where("id", args.id).one());
    if (map === undefined) return;
    const contents = await contentsOfMap(tx, map.id);
    if (
      ctx.location === "server" &&
      contents.grenadeLineups.some(
        (grenadeLineup) =>
          !canChangeGrenadeLineup(ctx.access, grenadeLineup, "grenadeLineup.delete"),
      )
    ) {
      reject(`${map.name} has Grenade Lineups you can't delete.`);
    }
    const use = { tx, ctx, now: Date.now() };
    await deleteMapContents(use, contents);
    await tx.mutate.map.delete({ id: map.id });
    await detachMedia(use, map.logoMediaId);
  }),
};
