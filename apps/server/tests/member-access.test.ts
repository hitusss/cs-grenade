import { assert, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { Array, Effect } from "effect";

import { permissions, everyoneRoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { instance, memberRole, role, rolePermission } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { migratedPGlite } from "@cs-grenade/db/testing";

import { memberAccessFromDatabase } from "@/features/access/member-access";

it.effect(
  "loads current Member access in one statement and rejects invalid grants",
  () =>
    Effect.gen(function* () {
      const client = yield* Effect.acquireRelease(Effect.sync(migratedPGlite), (client) =>
        Effect.promise(() => client.close()),
      );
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
        userID: member,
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
