import { resolve } from "node:path";
import { expect, it } from "@effect/vitest";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Effect } from "effect";

import { everyoneRoleId, permissions } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { instance, memberRole, role, rolePermission } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";

import { memberAccessFromDatabase } from "@/features/access/member-access";

it.effect(
  "loads current Member access in one statement and rejects invalid grants",
  () =>
    Effect.gen(function* () {
      const client = yield* Effect.acquireRelease(
        Effect.tryPromise(() => PGlite.create()),
        (client) => Effect.promise(() => client.close()),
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
        await migrate(db, {
          migrationsFolder: resolve(import.meta.dirname, "../../../packages/db/migrations"),
        });
        await db
          .insert(user)
          .values([owner, member].map((id) => ({ id, name: id, email: `${id}@example.org` })));
        await db.insert(instance).values({ ownerId: owner });
      });
      expect((yield* load(owner)).permissions).toEqual(new Set(permissions));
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
      expect(yield* load(member)).toEqual({
        userID: member,
        isOwner: false,
        rank: 2,
        permissions: new Set(["member.read", "map.update", "map.read", "role.read"]),
      });
      expect(statements).toBe(1);
      yield* Effect.tryPromise(() => db.delete(memberRole).where(eq(memberRole.userId, member)));
      expect((yield* load(member)).permissions).toEqual(new Set(["member.read"]));
      expect((yield* load(UserId.make("missing"))).permissions).toEqual(new Set());
      yield* Effect.tryPromise(async () => {
        await db.insert(role).values({ id: "", name: "Invalid", rank: 1 });
        await db.insert(memberRole).values({ userId: member, roleId: "" });
      });
      expect((yield* Effect.flip(load(member)))._tag).toBe("MemberAccessError");
      yield* Effect.tryPromise(() => db.delete(role).where(eq(role.id, "")));
      yield* Effect.tryPromise(() =>
        db.update(role).set({ rank: -1 }).where(eq(role.id, everyoneRoleId)),
      );
      expect((yield* Effect.flip(load(member)))._tag).toBe("MemberAccessError");
      yield* Effect.tryPromise(async () => {
        await db.update(role).set({ rank: 0 }).where(eq(role.id, everyoneRoleId));
        await client.exec(
          "INSERT INTO role_permission (role_id, permission) VALUES ('everyone', 'invalid')",
        );
      });
      expect((yield* Effect.flip(load(owner)))._tag).toBe("MemberAccessError");
    }),
  15000,
);
