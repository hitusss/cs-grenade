import { assert, it, afterAll, beforeAll, describe, expect, test } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array, Effect, Schema } from "effect";
import { TestClock } from "effect/testing";

import { type Permission, RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import { loadAccess, findMemberRank } from "../src/access/load.ts";
import { MutationRejected, SyncOperationError } from "../src/errors.ts";
import { findUsableInvite } from "../src/invites/usable.ts";
import { MemberRemovalBlock, RoleChangeBlock, RoleGrantBlock } from "../src/members/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { makeZero } from "./zero.ts";

const { client, zql, mutateAs, rejectionOf } = makeZero();

const sql = (query: string) => client.exec(query);

const memberWith = Effect.fnUntraced(function* (
  userID: string,
  {
    roleID,
    permissions,
  }: { readonly roleID: string; readonly permissions: ReadonlyArray<Permission> },
) {
  yield* mutateAs("owner", mutators.roles.create({ id: roleID, name: roleID }));
  yield* mutateAs("owner", mutators.roles.update({ id: roleID, permissions }));
  yield* mutateAs("owner", mutators.members.addRole({ userId: userID, roleId: roleID }));
});

beforeAll(() =>
  Effect.gen(function* () {
    yield* Effect.promise(() =>
      sql(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('admin', 'Admin', 'admin@test'),
      ('mod', 'Mod', 'mod@test'), ('viewer', 'Viewer', 'viewer@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `),
    );
    yield* memberWith("admin", { roleID: "admins", permissions: ["administrator"] });
    yield* memberWith("mod", {
      roleID: "mods",
      permissions: ["member.update", "invite.create", "invite.read"],
    });
    yield* memberWith("viewer", { roleID: "viewers", permissions: ["member.read", "invite.read"] });
    yield* mutateAs(
      "mod",
      mutators.invites.create({
        id: "AAAAAAAAAAAAAAAAAAAAAA",
        lifetime: "1d",
        roleIds: ["viewers"],
      }),
    );
  }),
);

afterAll(() => client.close());

describe("server mutations", () => {
  it.effect("the Zero callback uses the caller's Clock for Invite creation and expiry", () =>
    Effect.gen(function* () {
      const now = 1_700_000_000_000;
      const id = "DDDDDDDDDDDDDDDDDDDDDD";
      const request = mutators.invites.create({ id, lifetime: "1d", roleIds: [] });
      yield* TestClock.setTime(now);
      yield* mutateAs("owner", request);
      const { rows } = yield* Effect.promise(() =>
        client.query(
          "select created_at at time zone 'UTC' as created_at, expires_at from invite where id = $1",
          [id],
        ),
      );
      assert.deepEqual(rows, [
        { created_at: new Date(now), expires_at: new Date(now + 86_400_000) },
      ]);
    }),
  );

  it.effect(
    "unknown stored Permissions block authorization, granting, editing and Invite redemption",
    () =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          sql(
            `insert into role_permission (role_id, permission) values ('viewers', 'future.permission')`,
          ),
        );
        try {
          const invalidGrant = Effect.fnUntraced(function* <A, E>(
            effect: Effect.Effect<A, E>,
            operation: string,
          ) {
            const error = yield* Effect.flip(effect);
            assert.instanceOf(error, SyncOperationError);
            assert.strictEqual(error.operation, operation);
          });
          yield* invalidGrant(loadAccess(zql, UserId.make("viewer")), "Access.roles");
          yield* invalidGrant(
            findUsableInvite(zql, { inviteId: InviteId.make("AAAAAAAAAAAAAAAAAAAAAA"), now: 0 }),
            "Invites.lookup",
          );
          yield* invalidGrant(
            mutateAs("owner", mutators.members.addRole({ userId: "mod", roleId: "viewers" })),
            "Members.grantedRole",
          );
          yield* invalidGrant(
            mutateAs(
              "owner",
              mutators.invites.create({
                id: "EEEEEEEEEEEEEEEEEEEEEE",
                lifetime: "1d",
                roleIds: ["viewers"],
              }),
            ),
            "Invites.roles",
          );
          yield* invalidGrant(
            mutateAs("owner", mutators.roles.update({ id: "viewers", permissions: [] })),
            "Roles.grants",
          );
        } finally {
          yield* Effect.promise(() =>
            sql(`delete from role_permission where permission = 'future.permission'`),
          );
        }
      }),
  );

  it.effect("a domain rejection survives Zero validation and transaction rollback", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(mutateAs("mod", mutators.roles.delete({ id: "admins" })));
      deepStrictEqual(
        failure,
        new MutationRejected({
          reason: Rejection.cases.CannotDeleteRole.make({ roleId: "admins" }),
        }),
      );
    }),
  );

  it.effect("Member rejections distinguish protected Roles, the Owner and self-removal", () =>
    Effect.gen(function* () {
      const assignment = { userId: "viewer", roleId: "everyone" };
      const everyoneRole = yield* rejectionOf("owner", mutators.members.addRole(assignment));
      deepStrictEqual(
        everyoneRole,
        Rejection.cases.CannotGiveRole.make({
          ...assignment,
          block: RoleGrantBlock.cases.EveryoneRole.make({}),
        }),
      );

      const protectedRole = { userId: "viewer", roleId: "mods" };
      const roleTooHigh = yield* rejectionOf("mod", mutators.members.removeRole(protectedRole));
      deepStrictEqual(
        roleTooHigh,
        Rejection.cases.CannotTakeRole.make({
          ...protectedRole,
          block: RoleChangeBlock.cases.RoleTooHigh.make({}),
        }),
      );

      const ownerRemoval = yield* rejectionOf(
        "admin",
        mutators.members.remove({ userId: "owner" }),
      );
      deepStrictEqual(
        ownerRemoval,
        Rejection.cases.ProtectedMember.make({
          userId: "owner",
          block: MemberRemovalBlock.cases.Owner.make({}),
        }),
      );

      const selfRemoval = yield* rejectionOf("admin", mutators.members.remove({ userId: "admin" }));
      deepStrictEqual(
        selfRemoval,
        Rejection.cases.ProtectedMember.make({
          userId: "admin",
          block: MemberRemovalBlock.cases.Self.make({}),
        }),
      );
    }),
  );

  it.effect("Invite rejections identify the Invite and only the Roles at fault", () =>
    Effect.gen(function* () {
      const inviteId = "FFFFFFFFFFFFFFFFFFFFFF";
      const inviteWith = (roleIds: ReadonlyArray<string>) =>
        mutators.invites.create({ id: inviteId, lifetime: "1d", roleIds });

      const missingRole = yield* rejectionOf("mod", inviteWith(["viewers", "missing"]));
      deepStrictEqual(
        missingRole,
        Rejection.cases.MissingInviteRoles.make({ inviteId, roleIds: ["missing"] }),
      );

      const forbiddenRole = yield* rejectionOf("mod", inviteWith(["viewers", "admins"]));
      deepStrictEqual(
        forbiddenRole,
        Rejection.cases.InvalidInviteRoles.make({ inviteId, roleIds: ["admins"] }),
      );

      const existingId = "AAAAAAAAAAAAAAAAAAAAAA";
      const duplicateInvite = yield* rejectionOf(
        "mod",
        mutators.invites.create({ id: existingId, lifetime: "1d", roleIds: [] }),
      );
      deepStrictEqual(
        duplicateInvite,
        Rejection.cases.DuplicateInvite.make({ inviteId: existingId }),
      );
    }),
  );

  it.effect("a Member without the Permission learns nothing about whether a Role exists", () =>
    Effect.gen(function* () {
      for (const id of ["admins", "missing"]) {
        const updateDenied = yield* rejectionOf("mod", mutators.roles.update({ id, name: "X" }));
        deepStrictEqual(updateDenied, Rejection.cases.CannotEditRole.make({ roleId: id }));

        const deleteDenied = yield* rejectionOf("mod", mutators.roles.delete({ id }));
        deepStrictEqual(deleteDenied, Rejection.cases.CannotDeleteRole.make({ roleId: id }));

        const reorderDenied = yield* rejectionOf("mod", mutators.roles.reorder({ order: [id] }));
        deepStrictEqual(reorderDenied, Rejection.cases.CannotReorderRoles.make({}));
      }
    }),
  );

  it.effect("a Role taken away no longer counts for the Member's next change", () =>
    Effect.gen(function* () {
      const invite = (id: string) => mutators.invites.create({ id, lifetime: "1d", roleIds: [] });
      const beforeRemoval = yield* rejectionOf("mod", invite("BBBBBBBBBBBBBBBBBBBBBB"));
      assert.isUndefined(beforeRemoval);

      yield* mutateAs("owner", mutators.members.removeRole({ userId: "mod", roleId: "mods" }));
      const afterRemoval = yield* rejectionOf("mod", invite("CCCCCCCCCCCCCCCCCCCCCC"));
      deepStrictEqual(
        afterRemoval,
        Rejection.cases.CannotCreateInvite.make({ inviteId: "CCCCCCCCCCCCCCCCCCCCCC" }),
      );

      yield* mutateAs("owner", mutators.members.addRole({ userId: "mod", roleId: "mods" }));
    }),
  );

  it.effect("a removed Member's later mutations get nothing from @everyone", () =>
    Effect.gen(function* () {
      yield* Effect.promise(() =>
        sql(`insert into "user" (id, name, email) values ('leaving', 'Leaving', 'leaving@test')`),
      );
      yield* mutateAs(
        "owner",
        mutators.roles.update({ id: "everyone", permissions: ["role.create"] }),
      );
      try {
        const create = (id: string) => mutators.roles.create({ id, name: id });
        const whileMember = yield* rejectionOf("leaving", create("while-member"));
        assert.isUndefined(whileMember);

        yield* mutateAs("owner", mutators.members.remove({ userId: "leaving" }));
        const afterRemoval = yield* rejectionOf("leaving", create("after-removal"));
        deepStrictEqual(
          afterRemoval,
          Rejection.cases.CannotCreateRole.make({ roleId: "after-removal" }),
        );
      } finally {
        yield* mutateAs("owner", mutators.roles.update({ id: "everyone", permissions: [] }));
      }
    }),
  );
});

describe("optimistic mutations", () => {
  it.effect("removing a Member deletes their Invites and keeps everyone else's", () =>
    Effect.gen(function* () {
      yield* Effect.promise(() =>
        sql(`
          insert into "user" (id, name, email) values ('inviter', 'Inviter', 'inviter@test');
          insert into invite (id, created_by_id) values
            ('FFFFFFFFFFFFFFFFFFFFFF', 'inviter'), ('GGGGGGGGGGGGGGGGGGGGGG', 'inviter'),
            ('HHHHHHHHHHHHHHHHHHHHHH', 'admin');
        `),
      );
      yield* Effect.promise(() =>
        zql.transaction(async (tx) => {
          // Zero's client store has no foreign keys, so this keeps Postgres from cascading.
          await tx.dbTransaction.query("set local session_replication_role = replica", []);
          await mutators.members.remove.fn({
            args: { userId: "inviter" },
            tx,
            ctx: { location: "client", userID: "owner" },
          });
        }),
      );

      const { rows } = yield* Effect.promise(() =>
        client.query(
          `select id from invite where created_by_id in ('inviter', 'admin') order by id`,
        ),
      );
      assert.deepEqual(rows, [{ id: "HHHHHHHHHHHHHHHHHHHHHH" }]);
    }),
  );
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
        ["Access.owner", Effect.asVoid(findMemberRank(unavailable, member))],
        [
          "Invites.lookup",
          Effect.asVoid(
            findUsableInvite(unavailable, {
              inviteId: InviteId.make("AAAAAAAAAAAAAAAAAAAAAA"),
              now: 0,
            }),
          ),
        ],
      ] as const) {
        const failure = yield* Effect.flip(lookup);
        deepStrictEqual(failure, new SyncOperationError({ operation, cause }));
      }
    }),
  );

  const decodeGrants = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ roleId: RoleId })));
  const reachableRolePermissions = (value: unknown): globalThis.Array<string> => {
    if (typeof value !== "object" || value === null) {
      return [];
    }

    if (globalThis.Array.isArray(value)) {
      return Array.flatMap(value, reachableRolePermissions);
    } else {
      return Array.flatMap(globalThis.Object.entries(value), ([key, child]) =>
        key === "rolePermissions"
          ? Array.map(decodeGrants(child), (row) => row.roleId)
          : reachableRolePermissions(child),
      );
    }
  };

  it.effect("lists show a Member the Permissions of their own Roles only, without View Roles", () =>
    Effect.gen(function* () {
      const userID = UserId.make("viewer");
      const access = yield* loadAccess(zql, userID);
      const ctx = { location: "server", userID, access } as const;
      const args = undefined;
      const results = yield* Effect.promise(() =>
        Promise.all([
          zql.run(queries.access.viewerRoles.fn({ args, ctx })),
          zql.run(queries.access.instance.fn({ args, ctx })),
          zql.run(queries.members.list.fn({ args, ctx })),
          zql.run(queries.invites.list.fn({ args, ctx })),
          zql.run(queries.roles.list.fn({ args, ctx })),
        ]),
      );
      assert.include(JSON.stringify(results), '"admins"');
      assert.deepEqual(
        new globalThis.Set(Array.flatMap(results, reachableRolePermissions)),
        new globalThis.Set(["viewers"]),
      );
    }),
  );
});
