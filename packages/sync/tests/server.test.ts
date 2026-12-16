import type { Permission } from "@cs-grenade/contracts/access";
import type { ReadonlyJSONValue } from "@rocicorp/zero";

import { fileURLToPath } from "node:url";
import { it } from "@effect/vitest";
import { PGlite } from "@electric-sql/pglite";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Effect, Schema } from "effect";
import { TestClock } from "effect/testing";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";
import { relations } from "@cs-grenade/db/relations";

import { loadAccess, loadMemberRank } from "../src/access/load.ts";
import { findUsableInvite } from "../src/invites/usable.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { runMutationWithFreshAccess } from "../src/run-mutation.ts";
import { schema } from "../src/schema.ts";

const client = new PGlite();
const database = drizzle({ client, relations });
const zql = zeroDrizzle(schema, database);

interface Request {
  readonly mutator: { readonly mutatorName: string };
  readonly args: ReadonlyJSONValue | undefined;
}

const mutateAs = (userID: string, request: Request) =>
  zql.transaction((tx) =>
    Effect.runPromise(
      runMutationWithFreshAccess(
        tx,
        UserId.make(userID),
        request.mutator.mutatorName,
        request.args,
      ),
    ),
  );

const rejectionOf = (userID: string, request: Request) =>
  mutateAs(userID, request).then(
    () => undefined,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );

const sql = (query: string) => client.exec(query);

const memberWith = async (userID: string, roleID: string, permissions: Array<Permission>) => {
  await mutateAs("owner", mutators.roles.create({ id: roleID, name: roleID }));
  await mutateAs("owner", mutators.roles.update({ id: roleID, permissions }));
  await mutateAs("owner", mutators.members.addRole({ userId: userID, roleId: roleID }));
};

beforeAll(async () => {
  await migrate(database, {
    migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)),
  });
  await sql(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('admin', 'Admin', 'admin@test'),
      ('mod', 'Mod', 'mod@test'), ('viewer', 'Viewer', 'viewer@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `);
  await memberWith("admin", "admins", ["administrator"]);
  await memberWith("mod", "mods", ["member.update", "invite.create", "invite.read"]);
  await memberWith("viewer", "viewers", ["member.read", "invite.read"]);
  await mutateAs(
    "mod",
    mutators.invites.create({ id: "AAAAAAAAAAAAAAAAAAAAAA", lifetime: "1d", roleIds: ["viewers"] }),
  );
});

afterAll(() => client.close());

describe("server mutations", () => {
  it.effect("the Zero callback uses the caller's Clock for Invite creation and expiry", () =>
    Effect.gen(function* () {
      const now = 1_700_000_000_000;
      const id = "DDDDDDDDDDDDDDDDDDDDDD";
      const request = mutators.invites.create({ id, lifetime: "1d", roleIds: [] });
      yield* TestClock.setTime(now);
      const run = Effect.runPromiseWith(yield* Effect.context());
      yield* Effect.promise(() =>
        zql.transaction((tx) =>
          run(
            runMutationWithFreshAccess(
              tx,
              UserId.make("owner"),
              request.mutator.mutatorName,
              request.args,
            ),
          ),
        ),
      );
      const { rows } = yield* Effect.promise(() =>
        client.query(
          "select created_at at time zone 'UTC' as created_at, expires_at from invite where id = $1",
          [id],
        ),
      );
      expect(rows).toEqual([{ created_at: new Date(now), expires_at: new Date(now + 86_400_000) }]);
    }),
  );

  test("unknown stored Permissions block authorization, granting, editing and Invite redemption", async () => {
    await sql(
      `insert into role_permission (role_id, permission) values ('viewers', 'future.permission')`,
    );
    try {
      await expect(Effect.runPromise(loadAccess(zql, UserId.make("viewer")))).rejects.toMatchObject(
        {
          _tag: "SyncOperationError",
          operation: "Access.roles",
        },
      );
      await expect(
        Effect.runPromise(findUsableInvite(zql, InviteId.make("AAAAAAAAAAAAAAAAAAAAAA"), 0)),
      ).rejects.toMatchObject({ _tag: "SyncOperationError", operation: "Invites.lookup" });
      await expect(
        mutateAs("owner", mutators.members.addRole({ userId: "mod", roleId: "viewers" })),
      ).rejects.toMatchObject({ _tag: "SyncOperationError", operation: "Members.grantedRole" });
      await expect(
        mutateAs(
          "owner",
          mutators.invites.create({
            id: "EEEEEEEEEEEEEEEEEEEEEE",
            lifetime: "1d",
            roleIds: ["viewers"],
          }),
        ),
      ).rejects.toMatchObject({ _tag: "SyncOperationError", operation: "Invites.roles" });
      await expect(
        mutateAs("owner", mutators.roles.update({ id: "viewers", permissions: [] })),
      ).rejects.toMatchObject({ _tag: "SyncOperationError", operation: "Roles.grants" });
    } finally {
      await sql(`delete from role_permission where permission = 'future.permission'`);
    }
  });

  test("a domain rejection survives Zero validation and transaction rollback", async () => {
    await expect(mutateAs("mod", mutators.roles.delete({ id: "admins" }))).rejects.toMatchObject({
      _tag: "MutationRejected",
      message: "You can't delete Roles.",
    });
  });

  test("a Member without the Permission learns nothing about whether a Role exists", async () => {
    for (const id of ["admins", "missing"]) {
      expect(await rejectionOf("mod", mutators.roles.update({ id, name: "X" }))).toBe(
        "You can't edit Roles.",
      );
      expect(await rejectionOf("mod", mutators.roles.delete({ id }))).toBe(
        "You can't delete Roles.",
      );
    }
  });

  test("a Role taken away no longer counts for the Member's next change", async () => {
    const invite = (id: string) => mutators.invites.create({ id, lifetime: "1d", roleIds: [] });
    expect(await rejectionOf("mod", invite("BBBBBBBBBBBBBBBBBBBBBB"))).toBeUndefined();
    await mutateAs("owner", mutators.members.removeRole({ userId: "mod", roleId: "mods" }));
    expect(await rejectionOf("mod", invite("CCCCCCCCCCCCCCCCCCCCCC"))).toBe(
      "You can't create Invites.",
    );
    await mutateAs("owner", mutators.members.addRole({ userId: "mod", roleId: "mods" }));
  });

  test("a removed Member's later mutations get nothing from @everyone", async () => {
    await sql(`insert into "user" (id, name, email) values ('leaving', 'Leaving', 'leaving@test')`);
    await mutateAs(
      "owner",
      mutators.roles.update({ id: "everyone", permissions: ["role.create"] }),
    );
    try {
      const create = (id: string) => mutators.roles.create({ id, name: id });
      expect(await rejectionOf("leaving", create("while-member"))).toBeUndefined();
      await mutateAs("owner", mutators.members.remove({ userId: "leaving" }));
      expect(await rejectionOf("leaving", create("after-removal"))).toBe("You can't create Roles.");
    } finally {
      await mutateAs("owner", mutators.roles.update({ id: "everyone", permissions: [] }));
    }
  });
});

describe("database", () => {
  test("refuses a Role color that isn't #rrggbb, even from writers that skip the mutators", async () => {
    await expect(sql(`update role set color = 'red' where id = 'viewers'`)).rejects.toThrow(
      /role_color_hex/,
    );
    await expect(
      sql(`update role set color = '#a1b2c3' where id = 'viewers'`),
    ).resolves.toBeDefined();
  });
});

describe("server queries", () => {
  it.effect("database failures identify the operation without masquerading as missing rows", () =>
    Effect.gen(function* () {
      const member = UserId.make("member");
      const cause = new Error("offline");
      const unavailable = { run: () => Promise.reject(cause) };
      for (const [operation, lookup] of [
        ["Access.member", Effect.asVoid(loadAccess(unavailable, member))],
        ["Access.owner", Effect.asVoid(loadMemberRank(unavailable, member))],
        [
          "Invites.lookup",
          Effect.asVoid(findUsableInvite(unavailable, InviteId.make("AAAAAAAAAAAAAAAAAAAAAA"), 0)),
        ],
      ] as const) {
        const failure = yield* Effect.flip(lookup);
        expect(failure._tag).toBe("SyncOperationError");
        expect(failure.operation).toBe(operation);
        expect(failure.cause).toBe(cause);
      }
    }),
  );

  const decodeGrants = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ roleId: RoleId })));
  const reachableRolePermissions = (value: unknown): Array<string> => {
    if (Array.isArray(value)) return value.flatMap(reachableRolePermissions);
    if (typeof value !== "object" || value === null) return [];
    return Object.entries(value).flatMap(([key, child]) =>
      key === "rolePermissions"
        ? decodeGrants(child).map((row) => row.roleId)
        : reachableRolePermissions(child),
    );
  };

  test("lists show a Member the Permissions of their own Roles only, without View Roles", async () => {
    const userID = UserId.make("viewer");
    const access = await Effect.runPromise(loadAccess(zql, userID));
    const ctx = { location: "server", userID, access } as const;
    const args = undefined;
    const results = [
      await zql.run(queries.access.viewerRoles.fn({ args, ctx })),
      await zql.run(queries.access.instance.fn({ args, ctx })),
      await zql.run(queries.members.list.fn({ args, ctx })),
      await zql.run(queries.invites.list.fn({ args, ctx })),
      await zql.run(queries.roles.list.fn({ args, ctx })),
    ];
    expect(JSON.stringify(results)).toContain('"admins"');
    expect(new Set(results.flatMap(reachableRolePermissions))).toEqual(new Set(["viewers"]));
  });
});
