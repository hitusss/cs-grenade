import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../src/schema.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Array, Effect, Option } from "effect";
import { expect, test } from "vite-plus/test";

import { postgresForSuite } from "@cs-grenade/db/testing";

import { rejectStaleVersion } from "../src/reject-stale-version.ts";
import { Rejection } from "../src/rejection.ts";
import { schema } from "../src/schema.ts";

const database = postgresForSuite();

const seed = `
  insert into media (id, kind) values ('logo', 'mapLogo'), ('image', 'radar');
  insert into map (id, name, logo_media_id) values ('contested', 'Mirage', 'logo');
  insert into radar (id, map_id, name, image_media_id, sort_order)
    values ('main', 'contested', 'Main', 'image', 0);
  insert into landing_spot (id, radar_id, name, x, y) values ('window', 'main', 'Window', 0.5, 0.5);
  insert into grenade_lineup
    (id, landing_spot_id, name, grenade, side, throw_radar_id, throw_x, throw_y, mouse_button, jump_throw, movement)
    values ('contested', 'window', 'Window', 'smoke', 't', 'main', 0.1, 0.9, 'left', false, 'standing');
  insert into tactic (id, map_id, name, description, drawings)
    values ('contested', 'contested', 'Round', '', '[]')`;

const onStale = Rejection.cases.StaleTactic.make({ tacticId: "contested" });

const bumpVersionSql = {
  grenadeLineup: "update grenade_lineup set version = version + 1 where id = 'contested'",
  map: "update map set version = version + 1 where id = 'contested'",
  tactic: "update tactic set version = version + 1 where id = 'contested'",
};

test("two simultaneous saves of the same version let only one through", async () => {
  const pool = database().$client;
  await pool.query(seed);
  const zql = zeroDrizzle(schema, database());

  const saveOver = (table: keyof typeof bumpVersionSql) =>
    zql.transaction(async (tx) => {
      const transaction: Transaction<SyncSchema> = tx;
      const refusal = await Effect.runPromise(
        rejectStaleVersion(transaction, {
          table,
          id: "contested",
          currentVersion: 1,
          expectedVersion: 1,
          onStale,
        }).pipe(Effect.flip, Effect.option),
      );
      if (Option.isNone(refusal)) {
        await tx.dbTransaction.query("select pg_sleep(0.3)", []);
        await tx.dbTransaction.query(bumpVersionSql[table], []);
      }

      return refusal;
    });

  for (const table of ["grenadeLineup", "map", "tactic"] as const) {
    const refusals = await Promise.all([saveOver(table), saveOver(table)]);

    expect(Array.getSomes(refusals)).toEqual([onStale]);
  }
});
