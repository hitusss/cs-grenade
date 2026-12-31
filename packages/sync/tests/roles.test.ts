import { assert, it, describe } from "@effect/vitest";
import { assertSome } from "@effect/vitest/utils";
import { InputValidationError } from "@rocicorp/zero";
import { Array, Effect, Record, Schema } from "effect";

import { type Permission, RoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { InviteId } from "@cs-grenade/contracts/invites";

import { loadAccess } from "../src/access/load-access.ts";
import { SyncOperationError } from "../src/errors.ts";
import { findUsableInvite } from "../src/invites/find-usable-invite.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { createInvite, makeZeroWithMembers } from "./zero-with-members.ts";

const { client, zql, mutateAs, rejectionOf } = makeZeroWithMembers();

describe("server mutations", () => {
  it.effect(
    "unknown stored Permissions block authorization, granting, editing and Invite redemption",
    () =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          client.exec(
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
            mutateAs("owner", createInvite({ id: "EEEEEEEEEEEEEEEEEEEEEE", roleIds: ["viewers"] })),
            "Invites.roles",
          );
          yield* invalidGrant(
            mutateAs(
              "owner",
              mutators.roles.update({ id: "viewers", permissions: { added: [], removed: [] } }),
            ),
            "Roles.grants",
          );
        } finally {
          yield* Effect.promise(() =>
            client.exec(`delete from role_permission where permission = 'future.permission'`),
          );
        }
      }),
  );

  it.effect("two Members changing different Permissions of a Role keep both changes", () =>
    Effect.gen(function* () {
      const change = (permissions: {
        readonly added: ReadonlyArray<Permission>;
        readonly removed: ReadonlyArray<Permission>;
      }) => mutators.roles.update({ id: "shared", permissions });
      yield* mutateAs("owner", mutators.roles.create({ id: "shared", name: "Shared" }));
      yield* mutateAs("owner", change({ added: ["map.delete", "map.read"], removed: [] }));

      yield* mutateAs("admin", change({ added: [], removed: ["map.delete"] }));
      yield* mutateAs("owner", change({ added: ["tactic.read"], removed: [] }));

      const granted = yield* Effect.promise(() =>
        client.query(
          `select permission from role_permission where role_id = 'shared' order by permission`,
        ),
      );
      assert.deepEqual(granted.rows, [{ permission: "map.read" }, { permission: "tactic.read" }]);

      yield* mutateAs("owner", mutators.roles.delete({ id: "shared" }));
    }),
  );

  it.effect("a Member without the Permission learns nothing about whether a Role exists", () =>
    Effect.gen(function* () {
      for (const id of ["admins", "missing"]) {
        const updateDenied = yield* rejectionOf("mod", mutators.roles.update({ id, name: "X" }));
        assertSome(updateDenied, Rejection.cases.CannotEditRole.make({ roleId: id }));

        const deleteDenied = yield* rejectionOf("mod", mutators.roles.delete({ id }));
        assertSome(deleteDenied, Rejection.cases.CannotDeleteRole.make({ roleId: id }));

        const reorderDenied = yield* rejectionOf("mod", mutators.roles.reorder({ order: [id] }));
        assertSome(reorderDenied, Rejection.cases.CannotReorderRoles.make({}));
      }
    }),
  );

  it.effect("the server refuses a new Role with an overlong ID", () =>
    Effect.gen(function* () {
      const id = "a".repeat(2_680);
      const error = yield* Effect.flip(
        mutateAs("owner", mutators.roles.create({ id, name: "Overlong" })),
      );
      assert.instanceOf(error, InputValidationError);
    }),
  );
});

describe("server queries", () => {
  const decodeGrants = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ roleId: RoleId })));
  const reachableRolePermissions = (value: unknown): globalThis.Array<string> => {
    if (typeof value !== "object" || value === null) {
      return [];
    }

    if (globalThis.Array.isArray(value)) {
      return Array.flatMap(value, reachableRolePermissions);
    } else {
      return Array.flatMap(Record.toEntries(value), ([key, child]) =>
        key === "rolePermissions"
          ? Array.map(decodeGrants(child), (row) => row.roleId)
          : reachableRolePermissions(child),
      );
    }
  };

  it.effect("lists show a Member the Permissions of their own Roles only, without View Roles", () =>
    Effect.gen(function* () {
      const userId = UserId.make("viewer");
      const access = yield* loadAccess(zql, userId);
      const ctx = { location: "server", userId, access } as const;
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
