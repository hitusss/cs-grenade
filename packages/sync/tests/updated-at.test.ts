import { assert, it, afterAll, beforeAll, beforeEach, describe } from "@effect/vitest";
import { Array, Effect } from "effect";
import { TestClock } from "effect/testing";

import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { mutators } from "../src/mutators.ts";
import { makeZero } from "./zero.ts";
const { client, mutate, upload } = makeZero();

const longAgo = new Date("2000-01-01T00:00:00Z");
const touchedTables = ["instance", "role", "member_role", "map", "radar", "grenade_lineup"];

const isTouched = async ({ table, where }: { readonly table: string; readonly where: string }) => {
  const { rows } = await client.query<{ updated_at: Date }>(
    `select updated_at from ${table} where ${where}`,
  );
  assert.isTrue(Array.isArrayNonEmpty(rows));

  return Array.every(rows, (row) => row.updated_at > longAgo);
};

const grenadeLineup = ({
  imageMediaId,
  name,
}: {
  readonly imageMediaId: string;
  readonly name: string;
}) => ({
  id: "lineup",
  landingSpot: LandingSpotChoice.cases.New.make({
    id: LandingSpotId.make("window"),
    radarId: RadarId.make("mirage-main"),
    name: "Window",
    x: 0.5,
    y: 0.5,
  }),
  name,
  grenade: "smoke" as const,
  side: "t" as const,
  throwPosition: { radarId: "mirage-main", x: 0.1, y: 0.9 },
  mouseButton: "left" as const,
  jumpThrow: false,
  movement: "standing" as const,
  otherMovement: null,
  airTime: 1,
  description: "Aim at the antenna.",
  media: { imageMediaIds: [imageMediaId], videoMediaId: null },
});

let lineupImage = "";

beforeAll(() =>
  Effect.gen(function* () {
    yield* Effect.promise(() =>
      client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('member', 'Member', 'member@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `),
    );
    yield* mutate(mutators.roles.create({ id: "a", name: "A" }));
    yield* mutate(mutators.roles.create({ id: "b", name: "B" }));
    yield* mutate(mutators.members.addRole({ userId: "member", roleId: "a" }));
    const logoMediaId = upload("mapLogo");
    const imageMediaId = upload("radar");
    yield* mutate(
      mutators.maps.create({
        id: "mirage",
        name: "Mirage",
        logoMediaId,
        radars: [{ id: "mirage-main", name: "Main", imageMediaId }],
      }),
    );
    lineupImage = upload("grenadeLineupImage");
    yield* mutate(
      mutators.grenadeLineups.create(
        grenadeLineup({ imageMediaId: lineupImage, name: "Window smoke" }),
      ),
    );
  }),
);

beforeEach(() =>
  Effect.gen(function* () {
    for (const table of touchedTables) {
      yield* Effect.promise(() => client.query(`update ${table} set updated_at = $1`, [longAgo]));
    }
  }),
);

afterAll(() => client.close());

describe("updatedAt, which Zero mutators set themselves since Drizzle's $onUpdate skips them", () => {
  it.effect("moves when a Role is created above others, edited or reordered", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_700_000_000_000);
      yield* mutate(mutators.roles.create({ id: "c", name: "C" }));
      const created = yield* Effect.promise(() =>
        isTouched({ table: "role", where: `id in ('a', 'b')` }),
      );
      assert.strictEqual(created, true);

      yield* Effect.promise(() => client.query(`update role set updated_at = $1`, [longAgo]));
      yield* mutate(mutators.roles.update({ id: "a", name: "A2" }));
      const edited = yield* Effect.promise(() => isTouched({ table: "role", where: `id = 'a'` }));
      assert.strictEqual(edited, true);

      yield* Effect.promise(() => client.query(`update role set updated_at = $1`, [longAgo]));
      const { rows } = yield* Effect.promise(() =>
        client.query<{ id: string }>(
          `select id from role where id != 'everyone' order by rank desc`,
        ),
      );
      const [first, second, ...rest] = Array.map(rows, (row) => row.id);
      assert.isDefined(first);
      assert.isDefined(second);
      yield* mutate(mutators.roles.reorder({ order: [second, first, ...rest] }));
      const reordered = yield* Effect.promise(() =>
        isTouched({ table: "role", where: `id in ('${first}', '${second}')` }),
      );
      assert.strictEqual(reordered, true);
    }),
  );

  it.effect("moves when a Member is given a Role they already have", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_700_000_000_000);
      yield* mutate(mutators.members.addRole({ userId: "member", roleId: "a" }));
      const roleTouched = yield* Effect.promise(() =>
        isTouched({ table: "member_role", where: `user_id = 'member' and role_id = 'a'` }),
      );
      assert.strictEqual(roleTouched, true);
    }),
  );

  it.effect("moves when ownership is transferred", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_700_000_000_000);
      yield* mutate(mutators.ownership.transfer({ userId: "owner" }));
      const ownershipTouched = yield* Effect.promise(() =>
        isTouched({ table: "instance", where: "true" }),
      );
      assert.strictEqual(ownershipTouched, true);
    }),
  );

  it.effect("moves when a Map and its Radars are saved", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_700_000_000_000);
      const { rows } = yield* Effect.promise(() =>
        client.query<{ logo_media_id: string; image_media_id: string }>(
          `select logo_media_id, image_media_id from map join radar on radar.map_id = map.id`,
        ),
      );
      const [row] = rows;
      assert.isDefined(row);
      yield* mutate(
        mutators.maps.update({
          id: "mirage",
          expectedVersion: 1,
          name: "Mirage 2",
          logoMediaId: row.logo_media_id,
          radars: [{ id: "mirage-main", name: "Main 2", imageMediaId: row.image_media_id }],
        }),
      );
      const mapTouched = yield* Effect.promise(() =>
        isTouched({ table: "map", where: `id = 'mirage'` }),
      );
      assert.strictEqual(mapTouched, true);
      const radarTouched = yield* Effect.promise(() =>
        isTouched({ table: "radar", where: `id = 'mirage-main'` }),
      );
      assert.strictEqual(radarTouched, true);
    }),
  );

  it.effect("moves when a Grenade Lineup is saved", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(1_700_000_000_000);
      yield* mutate(
        mutators.grenadeLineups.update({
          ...grenadeLineup({ imageMediaId: lineupImage, name: "Window smoke 2" }),
          expectedVersion: 1,
          landingSpot: LandingSpotChoice.cases.Existing.make({ id: LandingSpotId.make("window") }),
        }),
      );
      const lineupTouched = yield* Effect.promise(() =>
        isTouched({ table: "grenade_lineup", where: `id = 'lineup'` }),
      );
      assert.strictEqual(lineupTouched, true);
    }),
  );
});
