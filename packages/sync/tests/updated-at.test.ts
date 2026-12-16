import type { MediaKind } from "@cs-grenade/contracts/media";
import type { ReadonlyJSONValue } from "@rocicorp/zero";

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Effect } from "effect";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";

import { mutators } from "../src/mutators.ts";
import { runMutationWithFreshAccess } from "../src/run-mutation.ts";
import { schema } from "../src/schema.ts";

const client = new PGlite();
const database = drizzle({ client, relations });
const zql = zeroDrizzle(schema, database);

interface Request {
  readonly mutator: { readonly mutatorName: string };
  readonly args: ReadonlyJSONValue | undefined;
}

const upload = async (kind: MediaKind) => {
  const id = crypto.randomUUID();
  await client.query(`insert into media (id, kind, uploaded_by_id) values ($1, $2, 'owner')`, [
    id,
    kind,
  ]);
  return id;
};

const mutate = (request: Request) =>
  zql.transaction((tx) =>
    Effect.runPromise(
      runMutationWithFreshAccess(
        tx,
        UserId.make("owner"),
        request.mutator.mutatorName,
        request.args,
      ),
    ),
  );

const longAgo = new Date("2000-01-01T00:00:00Z");
const touchedTables = ["instance", "role", "member_role", "map", "radar", "grenade_lineup"];

const isTouched = async (table: string, where: string) => {
  const { rows } = await client.query<{ updated_at: Date }>(
    `select updated_at from ${table} where ${where}`,
  );
  expect(rows).not.toHaveLength(0);
  return rows.every((row) => row.updated_at > longAgo);
};

const grenadeLineup = (imageMediaId: string, name: string) => ({
  id: "lineup",
  landingSpot: {
    _tag: "New" as const,
    id: "window",
    radarId: "mirage-main",
    name: "Window",
    x: 0.5,
    y: 0.5,
  },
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

beforeAll(async () => {
  await migrate(database, {
    migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)),
  });
  await client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('member', 'Member', 'member@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `);
  await mutate(mutators.roles.create({ id: "a", name: "A" }));
  await mutate(mutators.roles.create({ id: "b", name: "B" }));
  await mutate(mutators.members.addRole({ userId: "member", roleId: "a" }));
  await mutate(
    mutators.maps.create({
      id: "mirage",
      name: "Mirage",
      logoMediaId: await upload("mapLogo"),
      radars: [{ id: "mirage-main", name: "Main", imageMediaId: await upload("radar") }],
    }),
  );
  lineupImage = await upload("grenadeLineupImage");
  await mutate(mutators.grenadeLineups.create(grenadeLineup(lineupImage, "Window smoke")));
});

beforeEach(async () => {
  for (const table of touchedTables) {
    await client.query(`update ${table} set updated_at = $1`, [longAgo]);
  }
});

afterAll(() => client.close());

describe("updatedAt, which Zero mutators set themselves since Drizzle's $onUpdate skips them", () => {
  test("moves when a Role is created above others, edited or reordered", async () => {
    await mutate(mutators.roles.create({ id: "c", name: "C" }));
    expect(await isTouched("role", `id in ('a', 'b')`)).toBe(true);

    await client.query(`update role set updated_at = $1`, [longAgo]);
    await mutate(mutators.roles.update({ id: "a", name: "A2" }));
    expect(await isTouched("role", `id = 'a'`)).toBe(true);

    await client.query(`update role set updated_at = $1`, [longAgo]);
    const { rows } = await client.query<{ id: string }>(
      `select id from role where id != 'everyone' order by rank desc`,
    );
    const [first, second, ...rest] = rows.map((row) => row.id);
    await mutate(mutators.roles.reorder({ order: [second!, first!, ...rest] }));
    expect(await isTouched("role", `id in ('${first}', '${second}')`)).toBe(true);
  });

  test("moves when a Member is given a Role they already have", async () => {
    await mutate(mutators.members.addRole({ userId: "member", roleId: "a" }));
    expect(await isTouched("member_role", `user_id = 'member' and role_id = 'a'`)).toBe(true);
  });

  test("moves when ownership is transferred", async () => {
    await mutate(mutators.ownership.transfer({ userId: "owner" }));
    expect(await isTouched("instance", "true")).toBe(true);
  });

  test("moves when a Map and its Radars are saved", async () => {
    const { rows } = await client.query<{ logo_media_id: string; image_media_id: string }>(
      `select logo_media_id, image_media_id from map join radar on radar.map_id = map.id`,
    );
    await mutate(
      mutators.maps.update({
        id: "mirage",
        name: "Mirage 2",
        logoMediaId: rows[0]!.logo_media_id,
        radars: [{ id: "mirage-main", name: "Main 2", imageMediaId: rows[0]!.image_media_id }],
      }),
    );
    expect(await isTouched("map", `id = 'mirage'`)).toBe(true);
    expect(await isTouched("radar", `id = 'mirage-main'`)).toBe(true);
  });

  test("moves when a Grenade Lineup is saved", async () => {
    await mutate(
      mutators.grenadeLineups.update({
        ...grenadeLineup(lineupImage, "Window smoke 2"),
        landingSpot: { _tag: "Existing", id: "window" },
      }),
    );
    expect(await isTouched("grenade_lineup", `id = 'lineup'`)).toBe(true);
  });
});
