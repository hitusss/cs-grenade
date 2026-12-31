import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { Array, Effect } from "effect";

import { permissions, everyoneRoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";
import { instance, memberRole, role, rolePermission } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { loadAccess, schema } from "@cs-grenade/sync";

import { memberAccessFromDatabase } from "@/features/access/member-access";
import { scopedPGlite } from "./scoped-pglite.ts";

it.effect(
  "loads current Member access in one statement and rejects invalid grants",
  () =>
    Effect.gen(function* () {
      const client = yield* scopedPGlite;
      let statements = 0;
      const db = drizzle({
        client,
        logger: {
          logQuery: () => {
            statements++;
          },
        },
      });
      const owner = UserId.make("owner");
      const member = UserId.make("member");
      const { load } = memberAccessFromDatabase(db);

      yield* Effect.tryPromise(async () => {
        await db
          .insert(user)
          .values(
            Array.map([owner, member], (id) => ({ id, name: id, email: `${id}@example.org` })),
          );
        await db.insert(instance).values({ ownerId: owner });
      });

      const ownerAccess = yield* load(owner);
      assert.deepEqual(ownerAccess.permissions, new globalThis.Set(permissions));

      yield* Effect.tryPromise(async () => {
        await db.insert(role).values([
          { id: everyoneRoleId, name: "@everyone", rank: 0 },
          { id: "editor", name: "Editor", rank: 1 },
          { id: "senior", name: "Senior", rank: 2 },
          { id: "other", name: "Other", rank: 3 },
        ]);
        await db.insert(memberRole).values([
          { userId: member, roleId: "editor" },
          { userId: member, roleId: "senior" },
          { userId: owner, roleId: "other" },
        ]);
        await db.insert(rolePermission).values([
          { roleId: everyoneRoleId, permission: "member.read" },
          { roleId: "editor", permission: "map.update" },
          { roleId: "editor", permission: "role.read" },
          { roleId: "other", permission: "administrator" },
        ]);
      });
      statements = 0;
      const access = yield* load(member);
      assert.deepEqual(access, {
        userId: member,
        isOwner: false,
        rank: 2,
        permissions: new globalThis.Set([
          "member.read",
          "map.update",
          "map.read",
          "role.read",
        ] as const),
      });
      assert.strictEqual(statements, 1);

      yield* Effect.tryPromise(() => db.delete(memberRole).where(eq(memberRole.userId, member)));
      const remaining = yield* load(member);
      assert.deepEqual(remaining.permissions, new globalThis.Set(["member.read"]));
      const missing = yield* load(UserId.make("missing"));
      assert.deepEqual(missing.permissions, new globalThis.Set());

      yield* Effect.tryPromise(async () => {
        await db.insert(role).values({ id: "", name: "Invalid", rank: 1 });
        await db.insert(memberRole).values({ userId: member, roleId: "" });
      });
      const invalidRole = yield* Effect.flip(load(member));
      deepStrictEqual(invalidRole._tag, "MemberAccessError");

      yield* Effect.tryPromise(() => db.delete(role).where(eq(role.id, "")));

      yield* Effect.tryPromise(() =>
        db.update(role).set({ rank: -1 }).where(eq(role.id, everyoneRoleId)),
      );
      const invalidRank = yield* Effect.flip(load(member));
      deepStrictEqual(invalidRank._tag, "MemberAccessError");

      yield* Effect.tryPromise(async () => {
        await db.update(role).set({ rank: 0 }).where(eq(role.id, everyoneRoleId));
        await client.exec(
          "INSERT INTO role_permission (role_id, permission) VALUES ('everyone', 'invalid')",
        );
      });
      const invalidPermission = yield* Effect.flip(load(owner));
      deepStrictEqual(invalidPermission._tag, "MemberAccessError");
    }),
  15000,
);

it.effect(
  "the API and sync give a Member the same access",
  () =>
    Effect.gen(function* () {
      const client = yield* scopedPGlite;
      const db = drizzle({ client, relations });
      const zero = zeroDrizzle(schema, db);
      const { load } = memberAccessFromDatabase(db);
      const members = Array.map(["owner", "admin", "editor", "newcomer"], (id) => UserId.make(id));

      yield* Effect.tryPromise(async () => {
        await db
          .insert(user)
          .values(Array.map(members, (id) => ({ id, name: id, email: `${id}@example.org` })));
        await db.insert(instance).values({ ownerId: "owner" });
        await db.insert(role).values([
          { id: everyoneRoleId, name: "@everyone", rank: 0 },
          { id: "editor", name: "Editor", rank: 1 },
          { id: "admin", name: "Admin", rank: 2 },
        ]);
        await db.insert(memberRole).values([
          { userId: "admin", roleId: "admin" },
          { userId: "admin", roleId: "editor" },
          { userId: "editor", roleId: "editor" },
        ]);
        await db.insert(rolePermission).values([
          { roleId: everyoneRoleId, permission: "member.read" },
          { roleId: "editor", permission: "tactic.create" },
          { roleId: "admin", permission: "administrator" },
        ]);
      });

      const context = yield* Effect.context();
      const loadInSync = (userId: UserId) =>
        Effect.tryPromise((signal) =>
          zero.transaction((tx) =>
            Effect.runPromiseWith(context)(loadAccess(tx, userId), { signal }),
          ),
        );

      const fromApi = yield* Effect.forEach(members, load);
      const fromSync = yield* Effect.forEach(members, loadInSync);
      assert.deepEqual(fromSync, fromApi);
      assert.deepEqual(
        Array.map(fromApi, ({ permissions: { size } }) => size > 0),
        [true, true, true, true],
      );
    }),
  15000,
);
