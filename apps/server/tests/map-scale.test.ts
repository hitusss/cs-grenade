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
const large = process.env.MAP_SCALE === "large";
const lineupsPerRadar = large ? 10_000 : 1000;
const lineupCount = 10 * lineupsPerRadar;
const memberCount = large ? 32 : 2;
const fixture = `
  insert into "user" (id, name, email) values ('owner', 'Owner', 'owner@test');
  insert into instance (owner_id) values ('owner');
  insert into "user" (id, name, email)
    select 'member'||n, 'Member '||n, 'member'||n||'@test' from generate_series(1,${memberCount}) n;
  insert into role (id, name, rank) values ('readers', 'Readers', 1);
  insert into role_permission (role_id, permission) values ('readers', 'grenadeLineup.read');
  insert into member_role (user_id, role_id)
    select 'member'||n, 'readers' from generate_series(1,${memberCount}) n;
  create temporary table uploads as
    select kind, n, gen_random_uuid()::text as id
    from (values ('mapLogo', 10), ('radar', 10), ('grenadeLineupVideo', ${lineupCount}),
      ('grenadeLineupImage', ${3 * lineupCount})) as sizes(kind, total), generate_series(1, total) as n;
  insert into media (id, kind, attached_at) select id, kind, now() from uploads;
  insert into map (id, name, logo_media_id)
    select n::text, 'Map '||n, id from uploads where kind='mapLogo';
  insert into radar (id, map_id, name, image_media_id, sort_order)
    select 'r'||n, n::text, 'Radar', id, 0 from uploads where kind='radar';
  insert into landing_spot (id, radar_id, name, x, y)
    select 's'||n, 'r'||(1+(n-1)/${lineupsPerRadar / 10}), 'Spot '||n, 0.5, 0.5
    from generate_series(1,${lineupCount / 10}) n;
  insert into grenade_lineup (id, landing_spot_id, name, grenade, side, throw_radar_id,
    throw_x, throw_y, mouse_button, jump_throw, movement, video_media_id, description, created_by_id)
    select 'g'||n, 's'||(1+(n-1)/10), 'Lineup '||n, 'smoke', 'any', 'r'||(1+(n-1)/${lineupsPerRadar}),
      0.5, 0.5, 'left', false, 'standing', id, repeat('a',200), 'owner'
    from uploads where kind='grenadeLineupVideo';
  insert into grenade_lineup_image (media_id, grenade_lineup_id, sort_order)
    select id, 'g'||(1+(n-1)/3), (n-1)%3 from uploads where kind='grenadeLineupImage';
  insert into media (id, kind, created_at)
    select gen_random_uuid()::text, 'radar', now()-interval '2 days' from generate_series(1,500);
  analyze;
`;

test(
  `Map statistics and deletion stay bounded with ${lineupCount} Grenade Lineups`,
  async () => {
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
    const memberAccess = memberAccessFromDatabase(db);
    const members = Array.from({ length: memberCount }, (_, i) => UserId.make(`member${i + 1}`));
    const expected = Array.from({ length: 10 }, (_, i) => ({
      throwRadarId: `r${i + 1}`,
      count: lineupsPerRadar,
    }));
    const readCounts = async (memberID: UserId) => {
      const access = await Effect.runPromise(memberAccess.load(memberID));
      const ctx = { location: "server", userID: memberID, access } as const;
      return zero.run(queries.grenadeLineups.countsByThrowRadar.fn({ args: undefined, ctx }));
    };
    const counts = await readCounts(userID);
    expect(counts).toHaveLength(expected.length);
    expect(counts).toEqual(expect.arrayContaining(expected));
    statements = 0;
    const readStart = performance.now();
    const results = await Promise.all(members.map(readCounts));
    const readMs = performance.now() - readStart;
    expect(statements).toBe(memberCount * 2);
    for (const result of results) {
      expect(result).toHaveLength(expected.length);
      expect(result).toEqual(expect.arrayContaining(expected));
    }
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
    await pool.query("delete from member_role where user_id = 'member1'");
    statements = 0;
    const after = await Promise.all(members.map(readCounts));
    expect(statements).toBe(memberCount * 2);
    for (const [index, result] of after.entries()) {
      expect(result).toHaveLength(index === 0 ? 0 : 9);
      if (index !== 0) expect(result).toEqual(expect.arrayContaining(expected.slice(1)));
    }
    const { rows } = await pool.query(
      "select count(*)::int as detached from media where attached_at is null",
    );
    expect(rows).toEqual([{ detached: 4 * lineupsPerRadar + 2 }]);
    console.info({
      lineupCount,
      memberCount,
      readMs,
      bytes,
      cleanupMs,
      deleteMs,
      deleteStatements,
    });
  },
  large ? 240000 : 60000,
);
