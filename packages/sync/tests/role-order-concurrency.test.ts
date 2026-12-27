import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array, Effect, Option } from "effect";
import { beforeEach } from "vite-plus/test";

import { postgresForSuite } from "@cs-grenade/db/testing";

import { mutators } from "../src/mutators.ts";
import { Rejection } from "../src/rejection.ts";
import { concurrentMutations } from "./concurrent-mutations.ts";

const database = postgresForSuite();

beforeEach(async () => {
  await database().$client.query(`
    truncate "user", role cascade;
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('captain', 'Captain', 'captain@test');
    insert into instance (id, owner_id) values ('instance', 'owner');
    insert into role (id, name, rank) values
      ('everyone', '@everyone', 0), ('players', 'Players', 1),
      ('coaches', 'Coaches', 2), ('captains', 'Captains', 3);
    insert into role_permission (role_id, permission) values ('captains', 'role.update');
    insert into member_role (user_id, role_id) values ('captain', 'captains')`);
});

const { rejectionDuring } = concurrentMutations(database);

const reorderTo = (order: string[]) => ({
  userID: "owner",
  request: mutators.roles.reorder({ order }),
});

const rolesHighestFirst = async () => {
  const { rows } = await database().$client.query<{ readonly id: string }>(
    "select id from role order by rank desc, id",
  );

  return Array.map(rows, ({ id }) => id);
};

it.effect("creating a Role during a reorder keeps the new Role order", () =>
  Effect.gen(function* () {
    const rejection = yield* rejectionDuring({
      ongoing: reorderTo(["coaches", "captains", "players"]),
      next: {
        userID: "owner",
        request: mutators.roles.create({ id: "analysts", name: "Analysts" }),
      },
    });

    assert.isTrue(Option.isNone(rejection));

    const ids = yield* Effect.promise(rolesHighestFirst);
    assert.deepEqual(ids, ["coaches", "captains", "players", "analysts", "everyone"]);
  }),
);

it.effect("a Member can't move down a Role that was just placed above theirs", () =>
  Effect.gen(function* () {
    const rejection = yield* rejectionDuring({
      ongoing: reorderTo(["coaches", "captains", "players"]),
      next: {
        userID: "captain",
        request: mutators.roles.reorder({ order: ["captains", "players", "coaches"] }),
      },
    });

    deepStrictEqual(rejection, Option.some(Rejection.cases.RoleTooHighToMove.make({})));

    const ids = yield* Effect.promise(rolesHighestFirst);
    assert.deepEqual(ids, ["coaches", "captains", "players", "everyone"]);
  }),
);
