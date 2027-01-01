import { assert, it } from "@effect/vitest";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { Array, Effect } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";
import { UserId } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";
import { instance, memberRole, role, rolePermission } from "@cs-grenade/db/schema/access";
import { user } from "@cs-grenade/db/schema/auth";
import { loadAccess, schema } from "@cs-grenade/sync";

import { memberAccessFromDatabase } from "@/features/access/member-access";
import { scopedPGlite } from "./scoped-pglite.ts";

it.effect("a Member's Roles and Permissions load in one statement", () =>
  Effect.gen(function* () {
    const client = yield* scopedPGlite;
    yield* Effect.tryPromise(() =>
      client.exec(`
        insert into "user" (id, name, email) values ('member', 'Member', 'member@example.org');
        insert into role (id, name, rank) values
          ('everyone', '@everyone', 0), ('editor', 'Editor', 1), ('senior', 'Senior', 2);
        insert into role_permission (role_id, permission) values
          ('everyone', 'member.read'), ('editor', 'role.read');
        insert into member_role (user_id, role_id) values
          ('member', 'editor'), ('member', 'senior')`),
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

    const access = yield* memberAccessFromDatabase(db).load(UserId.make("member"));

    assert.strictEqual(access.rank, 2);
    assert.deepEqual(access.permissions, new globalThis.Set(["member.read", "role.read"] as const));
    assert.strictEqual(statements, 1);
  }),
);

it.effect("a Member whose stored Role or Permission is invalid gets an error, not access", () =>
  Effect.gen(function* () {
    const client = yield* scopedPGlite;
    const { load } = memberAccessFromDatabase(drizzle({ client }));
    yield* Effect.tryPromise(() =>
      client.exec(`
        insert into "user" (id, name, email) values
          ('no-role-id', 'A', 'a@example.org'), ('negative-rank', 'B', 'b@example.org'),
          ('unknown-permission', 'C', 'c@example.org');
        insert into role (id, name, rank) values
          ('', 'No ID', 1), ('below', 'Below', -1), ('unknown', 'Unknown', 1);
        insert into role_permission (role_id, permission) values ('unknown', 'grenade.fly');
        insert into member_role (user_id, role_id) values
          ('no-role-id', ''), ('negative-rank', 'below'), ('unknown-permission', 'unknown')`),
    );

    for (const id of ["no-role-id", "negative-rank", "unknown-permission"]) {
      const failure = yield* Effect.flip(load(UserId.make(id)));
      assert.strictEqual(failure._tag, "MemberAccessError", id);
    }
  }),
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
