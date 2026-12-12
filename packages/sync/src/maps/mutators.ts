import type { Transaction } from "@rocicorp/zero";
import type { MediaUse } from "../media/attach.ts";
import type { SyncSchema } from "../schema.ts";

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
import { zql } from "../schema.ts";

const MapId = Schema.String.check(Schema.isNonEmpty());

const CreateMap = Schema.Struct({
  id: MapId,
  name: MapName,
  logoMediaId: MediaId,
  radars: Radars,
});

const UpdateMap = Schema.Struct({
  id: Schema.String,
  name: Schema.optionalKey(MapName),
  logoMediaId: Schema.optionalKey(MediaId),
  radars: Schema.optionalKey(Radars),
});

const DeleteMap = Schema.Struct({ id: Schema.String });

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

/**
 * Replaces a Map's Radars with `radars`, in that order. Radars missing from the list
 * are deleted. Zero's insert skips ids that exist, so ids of other Maps' Radars are refused.
 */
const saveRadars = async (use: MediaUse, mapId: string, radars: ReadonlyArray<RadarDraft>) => {
  const { tx, now } = use;
  rejectDuplicateRadars(radars);
  const existing = await tx.run(
    zql.radar.where(
      "id",
      "IN",
      radars.map((radar) => radar.id),
    ),
  );
  if (existing.some((radar) => radar.mapId !== mapId)) {
    reject("A Radar with this id already belongs to another Map.");
  }
  const kept = new Map(existing.map((radar) => [radar.id, radar]));
  for (const radar of await tx.run(zql.radar.where("mapId", mapId))) {
    if (!radars.some((next) => next.id === radar.id)) {
      // Grenade Lineups are placed on a Radar, so removing it would lose them unseen.
      if (
        (await tx.run(zql.landingSpot.where("radarId", radar.id).one())) !== undefined ||
        (await tx.run(zql.grenadeLineup.where("throwRadarId", radar.id).one())) !== undefined
      ) {
        reject(`The Radar ${radar.name} has Grenade Lineups. Delete them first.`);
      }
      await tx.mutate.radar.delete({ id: radar.id });
      await detachMedia(use, radar.imageMediaId);
    }
  }
  for (const [sortOrder, radar] of radars.entries()) {
    const current = kept.get(radar.id);
    if (current === undefined) {
      await attachMedia(use, radar.imageMediaId, "radar");
      await tx.mutate.radar.insert({ ...radar, mapId, sortOrder, updatedAt: now });
    } else if (
      current.name !== radar.name ||
      current.imageMediaId !== radar.imageMediaId ||
      current.sortOrder !== sortOrder
    ) {
      await replaceMedia(use, current.imageMediaId, radar.imageMediaId, "radar");
      await tx.mutate.radar.update({ ...radar, sortOrder, updatedAt: now });
    }
  }
};

export const mapMutators = {
  create: defineMutator(Schema.toStandardSchemaV1(CreateMap), async ({ tx, ctx, args }) => {
    if (ctx.location === "server" && !can(ctx.access, "map.create")) {
      reject("You can't create Maps.");
    }
    // Zero's insert skips ids that exist, and the Radars below would join someone else's Map.
    if ((await tx.run(zql.map.where("id", args.id).one())) !== undefined) {
      reject("A Map with this id already exists.");
    }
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
    const radars = await tx.run(zql.radar.where("mapId", map.id));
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
    // Deleting a Map takes its Grenade Lineups with it, so it needs deleting them too.
    if (
      ctx.location === "server" &&
      grenadeLineups.some(
        (grenadeLineup) =>
          !canChangeGrenadeLineup(ctx.access, grenadeLineup, "grenadeLineup.delete"),
      )
    ) {
      reject(`${map.name} has Grenade Lineups you can't delete.`);
    }
    // Postgres cascades to the Radars and what's on them, but Zero's client store needs
    // them deleted too. Grenade Lineups go first: one can be thrown from a Radar other
    // than its Landing Spot's.
    const use = { tx, ctx, now: Date.now() };
    for (const grenadeLineup of grenadeLineups) {
      await deleteGrenadeLineupKeepingLandingSpot(use, grenadeLineup);
    }
    for (const landingSpot of landingSpots) {
      await tx.mutate.landingSpot.delete({ id: landingSpot.id });
    }
    for (const radar of radars) {
      await tx.mutate.radar.delete({ id: radar.id });
      await detachMedia(use, radar.imageMediaId);
    }
    await tx.mutate.map.delete({ id: map.id });
    await detachMedia(use, map.logoMediaId);
  }),
};
