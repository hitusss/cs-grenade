import { assert, it } from "@effect/vitest";
import { assertNone, deepStrictEqual } from "@effect/vitest/utils";
import { Array, Effect, Option } from "effect";
import { beforeEach } from "vite-plus/test";

import { Drawing } from "@cs-grenade/contracts/drawing";
import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";
import { postgresForSuite } from "@cs-grenade/db/testing";

import { RadarUse } from "../src/maps/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { Rejection } from "../src/rejection.ts";
import { concurrentMutations } from "./concurrent-mutations.ts";
import { grenadeLineupArgs } from "./grenade-lineup-args.ts";

const database = postgresForSuite();
const { rejectionOf, rejectionDuring } = concurrentMutations(database);

const logo = "00000000-0000-4000-8000-000000000001";
const mainImage = "00000000-0000-4000-8000-000000000002";
const roofImage = "00000000-0000-4000-8000-000000000003";
const ownerVideo = "00000000-0000-4000-8000-000000000004";
const mapperVideo = "00000000-0000-4000-8000-000000000005";

beforeEach(async () => {
  await database().$client.query(`
    truncate "user", role, map, media cascade;
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('mapper', 'Mapper', 'mapper@test');
    insert into instance (id, owner_id) values ('instance', 'owner');
    insert into role (id, name, rank) values
      ('everyone', '@everyone', 0), ('mappers', 'Mappers', 1);
    insert into role_permission (role_id, permission) values
      ('mappers', 'map.delete'), ('mappers', 'grenadeLineup.create');
    insert into member_role (user_id, role_id) values ('mapper', 'mappers');
    insert into media (id, kind, uploaded_by_id, attached_at) values
      ('${logo}', 'mapLogo', 'owner', now()), ('${mainImage}', 'radar', 'owner', now()),
      ('${roofImage}', 'radar', 'owner', now()),
      ('${ownerVideo}', 'grenadeLineupVideo', 'owner', null),
      ('${mapperVideo}', 'grenadeLineupVideo', 'mapper', null);
    insert into map (id, name, logo_media_id) values ('mirage', 'Mirage', '${logo}');
    insert into radar (id, map_id, name, image_media_id, sort_order) values
      ('main', 'mirage', 'Main', '${mainImage}', 1), ('roof', 'mirage', 'Roof', '${roofImage}', 0);
    insert into landing_spot (id, radar_id, name, x, y) values
      ('window', 'main', 'Window', 0.5, 0.5), ('door', 'main', 'Door', 0.2, 0.2)`);
});

const windowLandingSpot = LandingSpotChoice.cases.Existing.make({
  id: LandingSpotId.make("window"),
});
const doorLandingSpot = LandingSpotChoice.cases.Existing.make({ id: LandingSpotId.make("door") });

const newLandingSpotOnRoof = LandingSpotChoice.cases.New.make({
  id: LandingSpotId.make("antenna"),
  radarId: RadarId.make("roof"),
  name: "Antenna",
  x: 0.5,
  y: 0.5,
});

const createByMapper = {
  userId: "mapper",
  request: mutators.grenadeLineups.create(
    grenadeLineupArgs("old", {
      landingSpot: windowLandingSpot,
      throwRadarId: "main",
      media: { imageMediaIds: [], videoMediaId: mapperVideo },
    }),
  ),
};

const createByOwnerOn = (landingSpot: LandingSpotChoice) => ({
  userId: "owner",
  request: mutators.grenadeLineups.create(
    grenadeLineupArgs("new", {
      landingSpot,
      throwRadarId: "main",
      media: { imageMediaIds: [], videoMediaId: ownerVideo },
    }),
  ),
});

const deleteGrenadeLineup = ({ userId, id }: { readonly userId: string; readonly id: string }) => ({
  userId,
  request: mutators.grenadeLineups.delete({ id }),
});

const deleteMapByMapper = {
  userId: "mapper",
  request: mutators.maps.delete({ id: "mirage" }),
};

const removeRoof = {
  userId: "owner",
  request: mutators.maps.update({
    id: "mirage",
    expectedVersion: 1,
    name: "Mirage",
    logoMediaId: logo,
    radars: [{ id: "main", name: "Main", imageMediaId: mainImage }],
  }),
};

const idsIn = async (table: "grenade_lineup" | "landing_spot" | "tactic") => {
  const { rows } = await database().$client.query<{ readonly id: string }>(
    `select id from ${table} order by id`,
  );

  return Array.map(rows, ({ id }) => id);
};

it.effect(
  "deleting the last Grenade Lineup on a Landing Spot keeps one that is being saved there",
  () =>
    Effect.gen(function* () {
      yield* rejectionOf(createByMapper);

      const rejection = yield* rejectionDuring({
        ongoing: createByOwnerOn(windowLandingSpot),
        next: deleteGrenadeLineup({ userId: "mapper", id: "old" }),
      });

      assertNone(rejection);

      const ids = yield* Effect.promise(() => idsIn("grenade_lineup"));
      assert.deepEqual(ids, ["new"]);
    }),
);

it.effect(
  "moving the last Grenade Lineup off a Landing Spot keeps one that is being saved there",
  () =>
    Effect.gen(function* () {
      yield* rejectionOf(createByMapper);

      const rejection = yield* rejectionDuring({
        ongoing: createByOwnerOn(windowLandingSpot),
        next: {
          userId: "mapper",
          request: mutators.grenadeLineups.update({
            ...grenadeLineupArgs("old", {
              landingSpot: doorLandingSpot,
              throwRadarId: "main",
              media: { imageMediaIds: [], videoMediaId: mapperVideo },
            }),
            expectedVersion: 1,
          }),
        },
      });

      assertNone(rejection);

      const ids = yield* Effect.promise(() => idsIn("grenade_lineup"));
      assert.deepEqual(ids, ["new", "old"]);
    }),
);

it.effect("deleting the last two Grenade Lineups at the same time removes their Landing Spot", () =>
  Effect.gen(function* () {
    yield* rejectionOf(createByMapper);
    yield* rejectionOf(createByOwnerOn(windowLandingSpot));

    const rejection = yield* rejectionDuring({
      ongoing: deleteGrenadeLineup({ userId: "mapper", id: "old" }),
      next: deleteGrenadeLineup({ userId: "owner", id: "new" }),
    });

    assertNone(rejection);

    const ids = yield* Effect.promise(() => idsIn("landing_spot"));
    assert.deepEqual(ids, ["door"]);
  }),
);

it.effect("a Radar can't be removed while a Grenade Lineup is being saved on it", () =>
  Effect.gen(function* () {
    const rejection = yield* rejectionDuring({
      ongoing: createByOwnerOn(newLandingSpotOnRoof),
      next: removeRoof,
    });

    deepStrictEqual(
      rejection,
      Option.some(
        Rejection.cases.RadarInUse.make({
          mapId: "mirage",
          radarId: "roof",
          name: "Roof",
          use: RadarUse.cases.LandingSpot.make({}),
        }),
      ),
    );

    const ids = yield* Effect.promise(() => idsIn("grenade_lineup"));
    assert.deepEqual(ids, ["new"]);
  }),
);

const drawOnRoof = {
  userId: "owner",
  request: mutators.tactics.create({
    id: "execute",
    name: "Execute",
    side: "t",
    mapId: "mirage",
    description: null,
    drawings: [
      Drawing.cases.Arrow.make({
        radarId: RadarId.make("roof"),
        color: "#ffffff",
        from: { x: 0.1, y: 0.1 },
        to: { x: 0.2, y: 0.2 },
      }),
    ],
    grenadeLineupIds: [],
  }),
};

it.effect("a Radar can't be removed while a Tactic with drawings on it is being saved", () =>
  Effect.gen(function* () {
    const rejection = yield* rejectionDuring({ ongoing: drawOnRoof, next: removeRoof });

    deepStrictEqual(
      rejection,
      Option.some(
        Rejection.cases.RadarInUse.make({
          mapId: "mirage",
          radarId: "roof",
          name: "Roof",
          use: RadarUse.cases.Drawing.make({}),
        }),
      ),
    );
  }),
);

it.effect("a Tactic can't keep drawings on a Radar that is being removed", () =>
  Effect.gen(function* () {
    const rejection = yield* rejectionDuring({ ongoing: removeRoof, next: drawOnRoof });

    deepStrictEqual(
      rejection,
      Option.some(
        Rejection.cases.DrawingOutsideMap.make({
          mapId: "mirage",
          tacticId: "execute",
          radarId: "roof",
        }),
      ),
    );
  }),
);

it.effect(
  "a Map can't be deleted while a Grenade Lineup that the Member may not delete is being saved",
  () =>
    Effect.gen(function* () {
      const rejection = yield* rejectionDuring({
        ongoing: createByOwnerOn(newLandingSpotOnRoof),
        next: deleteMapByMapper,
      });

      deepStrictEqual(
        rejection,
        Option.some(
          Rejection.cases.MapHasProtectedGrenadeLineups.make({ mapId: "mirage", name: "Mirage" }),
        ),
      );

      const ids = yield* Effect.promise(() => idsIn("grenade_lineup"));
      assert.deepEqual(ids, ["new"]);
    }),
);

it.effect(
  "a Map can't be deleted while a Tactic that the Member may not delete is being saved",
  () =>
    Effect.gen(function* () {
      const rejection = yield* rejectionDuring({
        ongoing: {
          userId: "owner",
          request: mutators.tactics.create({
            id: "execute",
            name: "Execute",
            side: "t",
            mapId: "mirage",
            description: null,
            drawings: [],
            grenadeLineupIds: [],
          }),
        },
        next: deleteMapByMapper,
      });

      deepStrictEqual(
        rejection,
        Option.some(
          Rejection.cases.MapHasProtectedTactics.make({ mapId: "mirage", name: "Mirage" }),
        ),
      );

      const ids = yield* Effect.promise(() => idsIn("tactic"));
      assert.deepEqual(ids, ["execute"]);
    }),
);
