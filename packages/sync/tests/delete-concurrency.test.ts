import { Array, Option } from "effect";
import { beforeEach, expect, test } from "vite-plus/test";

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
  userID: "mapper",
  request: mutators.grenadeLineups.create(
    grenadeLineupArgs("old", { landingSpot: windowLandingSpot, videoMediaId: mapperVideo }),
  ),
};

const createByOwnerOn = (landingSpot: LandingSpotChoice) => ({
  userID: "owner",
  request: mutators.grenadeLineups.create(
    grenadeLineupArgs("new", { landingSpot, videoMediaId: ownerVideo }),
  ),
});

const deleteGrenadeLineup = ({ userID, id }: { readonly userID: string; readonly id: string }) => ({
  userID,
  request: mutators.grenadeLineups.delete({ id }),
});

const deleteMapByMapper = {
  userID: "mapper",
  request: mutators.maps.delete({ id: "mirage" }),
};

const idsIn = async (table: "grenade_lineup" | "landing_spot" | "tactic") => {
  const { rows } = await database().$client.query<{ readonly id: string }>(
    `select id from ${table} order by id`,
  );

  return Array.map(rows, ({ id }) => id);
};

test("deleting the last Grenade Lineup on a Landing Spot keeps one that is being saved there", async () => {
  await rejectionOf(createByMapper);

  const rejection = await rejectionDuring({
    ongoing: createByOwnerOn(windowLandingSpot),
    next: deleteGrenadeLineup({ userID: "mapper", id: "old" }),
  });

  expect(rejection).toEqual(Option.none());
  expect(await idsIn("grenade_lineup")).toEqual(["new"]);
});

test("moving the last Grenade Lineup off a Landing Spot keeps one that is being saved there", async () => {
  await rejectionOf(createByMapper);

  const rejection = await rejectionDuring({
    ongoing: createByOwnerOn(windowLandingSpot),
    next: {
      userID: "mapper",
      request: mutators.grenadeLineups.update({
        ...grenadeLineupArgs("old", { landingSpot: doorLandingSpot, videoMediaId: mapperVideo }),
        expectedVersion: 1,
      }),
    },
  });

  expect(rejection).toEqual(Option.none());
  expect(await idsIn("grenade_lineup")).toEqual(["new", "old"]);
});

test("deleting the last two Grenade Lineups at the same time removes their Landing Spot", async () => {
  await rejectionOf(createByMapper);
  await rejectionOf(createByOwnerOn(windowLandingSpot));

  const rejection = await rejectionDuring({
    ongoing: deleteGrenadeLineup({ userID: "mapper", id: "old" }),
    next: deleteGrenadeLineup({ userID: "owner", id: "new" }),
  });

  expect(rejection).toEqual(Option.none());
  expect(await idsIn("landing_spot")).toEqual(["door"]);
});

test("a Radar can't be removed while a Grenade Lineup is being saved on it", async () => {
  const rejection = await rejectionDuring({
    ongoing: createByOwnerOn(newLandingSpotOnRoof),
    next: {
      userID: "owner",
      request: mutators.maps.update({
        id: "mirage",
        expectedVersion: 1,
        radars: [{ id: "main", name: "Main", imageMediaId: mainImage }],
      }),
    },
  });

  expect(rejection).toEqual(
    Option.some(
      Rejection.cases.RadarInUse.make({
        mapId: "mirage",
        radarId: "roof",
        name: "Roof",
        use: RadarUse.cases.LandingSpot.make({}),
      }),
    ),
  );
  expect(await idsIn("grenade_lineup")).toEqual(["new"]);
});

test("a Map can't be deleted while a Grenade Lineup that the Member may not delete is being saved", async () => {
  const rejection = await rejectionDuring({
    ongoing: createByOwnerOn(newLandingSpotOnRoof),
    next: deleteMapByMapper,
  });

  expect(rejection).toEqual(
    Option.some(Rejection.cases.MapHasProtectedLineups.make({ mapId: "mirage", name: "Mirage" })),
  );
  expect(await idsIn("grenade_lineup")).toEqual(["new"]);
});

test("a Map can't be deleted while a Tactic that the Member may not delete is being saved", async () => {
  const rejection = await rejectionDuring({
    ongoing: {
      userID: "owner",
      request: mutators.tactics.create({
        id: "execute",
        name: "Execute",
        side: "t",
        mapId: "mirage",
        description: "",
        drawings: [],
        grenadeLineupIds: [],
      }),
    },
    next: deleteMapByMapper,
  });

  expect(rejection).toEqual(
    Option.some(Rejection.cases.MapHasProtectedTactics.make({ mapId: "mirage", name: "Mirage" })),
  );
  expect(await idsIn("tactic")).toEqual(["execute"]);
});
