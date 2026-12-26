import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../src/schema.ts";
import type { Request } from "./zero.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Array, Effect, Option } from "effect";
import { beforeEach, expect, test } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";
import { postgresForSuite, waitForBlockedTransaction } from "@cs-grenade/db/testing";

import { MutationRejected } from "../src/errors.ts";
import { mutators } from "../src/mutators.ts";
import { Rejection } from "../src/rejection.ts";
import { runMutation } from "../src/run-mutation.ts";
import { schema } from "../src/schema.ts";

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

interface MemberRequest {
  readonly userID: string;
  readonly request: Request;
}

const mutate = (tx: Transaction<SyncSchema>, { userID, request }: MemberRequest) =>
  Effect.runPromise(
    runMutation(tx, {
      userID: UserId.make(userID),
      name: request.mutator.mutatorName,
      args: request.args,
    }),
  );

const rejectionOf = async (memberRequest: MemberRequest) => {
  try {
    await zeroDrizzle(schema, database()).transaction((tx) => mutate(tx, memberRequest));

    return Option.none<Rejection>();
  } catch (error) {
    if (error instanceof MutationRejected) {
      return Option.some(error.reason);
    }

    throw error;
  }
};

const rejectionDuringReorder = async (
  memberRequest: MemberRequest,
  { order }: { readonly order: string[] },
) => {
  const { rejection } = await zeroDrizzle(schema, database()).transaction(async (tx) => {
    await mutate(tx, { userID: "owner", request: mutators.roles.reorder({ order }) });
    const rejection = rejectionOf(memberRequest);
    await waitForBlockedTransaction(database().$client);

    return { rejection };
  });

  return rejection;
};

const rolesHighestFirst = async () => {
  const { rows } = await database().$client.query<{ readonly id: string }>(
    "select id from role order by rank desc, id",
  );

  return Array.map(rows, ({ id }) => id);
};

test("creating a Role during a reorder keeps the new Role order", async () => {
  const rejection = await rejectionDuringReorder(
    {
      userID: "owner",
      request: mutators.roles.create({ id: "analysts", name: "Analysts" }),
    },
    { order: ["coaches", "captains", "players"] },
  );

  expect(rejection).toEqual(Option.none());
  expect(await rolesHighestFirst()).toEqual([
    "coaches",
    "captains",
    "players",
    "analysts",
    "everyone",
  ]);
});

test("a Member can't move down a Role that was just placed above theirs", async () => {
  const rejection = await rejectionDuringReorder(
    {
      userID: "captain",
      request: mutators.roles.reorder({ order: ["captains", "players", "coaches"] }),
    },
    { order: ["coaches", "captains", "players"] },
  );

  expect(rejection).toEqual(Option.some(Rejection.cases.RoleTooHighToMove.make({})));
  expect(await rolesHighestFirst()).toEqual(["coaches", "captains", "players", "everyone"]);
});
