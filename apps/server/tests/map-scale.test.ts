import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/node-postgres";
import { Effect } from "effect";
import { expect, test } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";
import { postgresForSuite } from "@cs-grenade/db/testing";
import { mutators, queries, runMutationWithFreshAccess, schema } from "@cs-grenade/sync";

import { memberAccessFromDatabase } from "@/features/access/member-access";
import { mediaRecordsFromDatabase } from "@/features/media/media-records";

const database = postgresForSuite();
const fixture = `
  insert into "user" (id, name, email) values ('owner', 'Owner', 'owner@test');
  insert into instance (owner_id) values ('owner');
  create temporary table uploads as
    select kind, n, gen_random_uuid()::text as id
    from (values ('mapLogo', 10), ('radar', 10), ('grenadeLineupVideo', 10000),
      ('grenadeLineupImage', 30000)) as sizes(kind, total), generate_series(1, total) as n;
  insert into media (id, kind, attached_at) select id, kind, now() from uploads;
  insert into map (id, name, logo_media_id)
    select n::text, 'Map '||n, id from uploads where kind='mapLogo';
  insert into radar (id, map_id, name, image_media_id, sort_order)
    select 'r'||n, n::text, 'Radar', id, 0 from uploads where kind='radar';
  insert into landing_spot (id, radar_id, name, x, y)
    select 's'||n, 'r'||(1+(n-1)/100), 'Spot '||n, 0.5, 0.5 from generate_series(1,1000) n;
  insert into grenade_lineup (id, landing_spot_id, name, grenade, side, throw_radar_id,
    throw_x, throw_y, mouse_button, jump_throw, movement, video_media_id, description, created_by_id)
    select 'g'||n, 's'||(1+(n-1)/10), 'Lineup '||n, 'smoke', 'any', 'r'||(1+(n-1)/1000),
      0.5, 0.5, 'left', false, 'standing', id, repeat('a',200), 'owner'
    from uploads where kind='grenadeLineupVideo';
  insert into grenade_lineup_image (media_id, grenade_lineup_id, sort_order)
    select id, 'g'||(1+(n-1)/3), (n-1)%3 from uploads where kind='grenadeLineupImage';
  insert into media (id, kind, created_at)
    select gen_random_uuid()::text, 'radar', now()-interval '2 days' from generate_series(1,500);
  analyze;
`;

test("Map statistics and deletion stay bounded with 10,000 Grenade Lineups", async () => {
  const pool = database().$client;
  await pool.query(fixture);
  let statements = 0;
  const db = drizzle({
    client: pool,
    relations,
    logger: {
      logQuery: () => {
        statements++;
      },
    },
  });
  const zero = zeroDrizzle(schema, db);
  const userID = UserId.make("owner");
  const access = await Effect.runPromise(memberAccessFromDatabase(db).load(userID));
  expect(statements).toBe(1);
  const ctx = { location: "server", userID, access } as const;
  const countsQuery = queries.grenadeLineups.countsByThrowRadar.fn({ args: undefined, ctx });
  const counts = await zero.run(countsQuery);
  expect(counts).toHaveLength(10);
  expect(counts.every(({ count }) => count === 1000)).toBe(true);
  const bytes = new TextEncoder().encode(JSON.stringify(counts)).length;
  expect(bytes).toBeLessThan(1024);
  const records = mediaRecordsFromDatabase(db);
  const cleanupStart = performance.now();
  const removed = await Effect.runPromise(records.forgetUnused(new Date(), 500));
  const cleanupMs = performance.now() - cleanupStart;
  expect(removed).toHaveLength(500);
  const request = mutators.maps.delete({ id: "1" });
  statements = 0;
  const start = performance.now();
  await zero.transaction((tx) =>
    Effect.runPromise(
      runMutationWithFreshAccess(tx, userID, request.mutator.mutatorName, request.args),
    ),
  );
  const deleteMs = performance.now() - start;
  const deleteStatements = statements;
  expect(deleteStatements).toBeLessThanOrEqual(10);
  expect(await zero.run(countsQuery)).toHaveLength(9);
  const { rows } = await pool.query(
    "select count(*)::int as detached from media where attached_at is null",
  );
  expect(rows).toEqual([{ detached: 4002 }]);
  console.info({ bytes, cleanupMs, deleteMs, deleteStatements });
}, 60000);
