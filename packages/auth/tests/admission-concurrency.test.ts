import { Array, pipe } from "effect";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { Admission } from "@cs-grenade/contracts/auth";
import { postgresForSuite } from "@cs-grenade/db/testing";

import { createAuth } from "../src/index.ts";
import { authOptions, discordIdOf, discordSignup, mockDiscord } from "./discord-signup.ts";

const database = postgresForSuite();

beforeEach(async () => {
  mockDiscord();
  await database().$client.query('truncate "user", role cascade');
});

afterEach(() => {
  vi.restoreAllMocks();
});

const race = async (admission: Admission) => {
  const pool = database().$client;
  const joinAs = discordSignup(createAuth({ ...authOptions, database: database() }));
  const setup = Admission.guards.setup(admission);
  const table = setup ? "instance" : "invite";
  const names = ["alex", "sam"];
  const waitingWriters = async () => {
    const { rowCount } = await pool.query(
      `select distinct pid from pg_locks
       where relation = $1::regclass and mode = 'RowExclusiveLock' and not granted`,
      [table],
    );
    return rowCount;
  };
  const gate = await pool.connect();
  const releaseWhenBothBlocked = async () => {
    try {
      await expect.poll(waitingWriters, { timeout: 3000 }).toBe(2);
    } finally {
      await gate.query("rollback");
    }
  };
  try {
    await gate.query("begin");
    await gate.query(`lock table ${table} in share mode`);
    const [attempts, barrier] = await Promise.allSettled([
      Promise.all(
        Array.map(names, async (name) => ({ name, redirect: await joinAs(name, admission) })),
      ),
      releaseWhenBothBlocked(),
    ]);
    if (attempts.status === "rejected") {
      throw attempts.reason;
    }

    if (barrier.status === "rejected") {
      throw barrier.reason;
    }

    const results = attempts.value;
    const winners = Array.filter(results, ({ redirect }) => redirect.pathname === "/");
    expect(winners).toHaveLength(1);
    const winner = winners[0]?.name;
    if (!winner) {
      throw new Error("Missing winner");
    }

    expect(
      pipe(
        results,
        Array.filter(({ name }) => name !== winner),
        Array.map(({ redirect }) => redirect.searchParams.get("error")),
      ),
    ).toEqual([setup ? "SETUP_CLAIMED" : "INVITE_INVALID"]);
    expect(
      (
        await pool.query(
          `select u.name, a.account_id, s.id is not null as signed_in from "user" u
      left join account a on a.user_id = u.id left join session s on s.user_id = u.id where u.name = any($1)`,
          [names],
        )
      ).rows,
    ).toEqual([{ name: winner, account_id: discordIdOf(winner), signed_in: true }]);

    return winner;
  } finally {
    gate.release(true);
  }
};

test("simultaneous Setup claims admit only the new Owner", async () => {
  const winner = await race(Admission.cases.setup.make({ token: authOptions.ownerSetupToken }));
  const pool = database().$client;
  expect(
    (await pool.query(`select u.name from instance i join "user" u on u.id = i.owner_id`)).rows,
  ).toEqual([{ name: winner }]);
  expect((await pool.query("select id from role")).rows).toEqual([{ id: "everyone" }]);
});

test("simultaneous redemptions admit one Member and grant the Invite's Roles once", async () => {
  const pool = database().$client;
  await pool.query(`insert into "user" (id, name, email) values ('owner', 'Owner', 'owner@test');
    insert into instance (id, owner_id) values ('instance', 'owner');
    insert into role (id, name, rank) values ('players', 'Players', 1);
    insert into invite (id, secret_hash, created_by_id)
      values ('single-use-concurrent-invite', encode(sha256('secret-of-concurrent-invite'), 'hex'), 'owner');
    insert into invite_role (invite_id, role_id) values ('single-use-concurrent-invite', 'players')`);
  const winner = await race(Admission.cases.invite.make({ secret: "secret-of-concurrent-invite" }));
  expect((await pool.query("select id from invite")).rows).toEqual([]);
  expect((await pool.query("select * from invite_role")).rows).toEqual([]);
  expect(
    (
      await pool.query(
        `select u.name, mr.role_id from member_role mr join "user" u on u.id = mr.user_id`,
      )
    ).rows,
  ).toEqual([{ name: winner, role_id: "players" }]);
});
