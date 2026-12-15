import type { Permission } from "@cs-grenade/contracts/access";
import type { ReadonlyJSONValue } from "@rocicorp/zero";

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as Effect from "effect/Effect";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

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
      runMutationWithFreshAccess(tx, userID, request.mutator.mutatorName, request.args),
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
  test("database failures identify the operation without masquerading as missing rows", async () => {
    const cause = new Error("offline");
    const unavailable = { run: () => Promise.reject(cause) };
    for (const [operation, lookup] of [
      ["Access.member", Effect.asVoid(loadAccess(unavailable, "member"))],
      ["Access.owner", Effect.asVoid(loadMemberRank(unavailable, "member"))],
      ["Invites.lookup", Effect.asVoid(findUsableInvite(unavailable, "invite", 0))],
    ] as const) {
      const failure = await Effect.runPromise(Effect.flip(lookup));
      expect(failure._tag).toBe("SyncOperationError");
      expect(failure.operation).toBe(operation);
      expect(failure.cause).toBe(cause);
    }
  });

  const reachableRolePermissions = (value: unknown): Array<string> => {
    if (Array.isArray(value)) return value.flatMap(reachableRolePermissions);
    if (typeof value !== "object" || value === null) return [];
    return Object.entries(value).flatMap(([key, child]) =>
      key === "rolePermissions"
        ? (child as ReadonlyArray<{ roleId: string }>).map((row) => row.roleId)
        : reachableRolePermissions(child),
    );
  };

  test("lists show a Member the Permissions of their own Roles only, without View Roles", async () => {
    const access = await Effect.runPromise(loadAccess(zql, "viewer"));
    const ctx = { location: "server", userID: "viewer", access } as const;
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
