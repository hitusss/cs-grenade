import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../src/schema.ts";

import { it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Array, Effect, Option, Record } from "effect";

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
  insert into tactic (id, map_id, name, side, description, drawings)
    values ('contested', 'contested', 'Round', 'any', '', '[]')`;

const onStale = Rejection.cases.StaleTactic.make({ tacticId: "contested" });

const bumpVersionSql = {
  grenadeLineup: "update grenade_lineup set version = version + 1 where id = 'contested'",
  map: "update map set version = version + 1 where id = 'contested'",
  tactic: "update tactic set version = version + 1 where id = 'contested'",
};

it.effect("two simultaneous saves of the same version let only one through", () =>
  Effect.gen(function* () {
    yield* Effect.promise(() => database().$client.query(seed));
    const zql = zeroDrizzle(schema, database());
    const context = yield* Effect.context();
    const run = Effect.runPromiseWith(context);

    const saveOver = (table: keyof typeof bumpVersionSql) =>
      Effect.promise((signal) =>
        zql.transaction(async (tx) => {
          const transaction: Transaction<SyncSchema> = tx;
          const refusal = await run(
            rejectStaleVersion(transaction, {
              table,
              id: "contested",
              currentVersion: 1,
              expectedVersion: 1,
              onStale,
            }).pipe(Effect.flip, Effect.option),
            { signal },
          );
          if (Option.isNone(refusal)) {
            await tx.dbTransaction.query("select pg_sleep(0.3)", []);
            await tx.dbTransaction.query(bumpVersionSql[table], []);
          }

          return refusal;
        }),
      );

    for (const table of Record.keys(bumpVersionSql)) {
      const refusals = yield* Effect.all([saveOver(table), saveOver(table)], {
        concurrency: "unbounded",
      });

      deepStrictEqual(Array.getSomes(refusals), [onStale]);
    }
  }),
);
