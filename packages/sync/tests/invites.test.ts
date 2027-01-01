import { assert, it, describe } from "@effect/vitest";
import { assertNone, assertSome } from "@effect/vitest/utils";
import { Array, DateTime, Effect } from "effect";
import { TestClock } from "effect/testing";

import { UserId } from "@cs-grenade/contracts/auth";

import { loadAccess } from "../src/access/load-access.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { createInvite, secretHashOf, makeZeroWithMembers } from "./zero-with-members.ts";

const { client, zql, mutateAs, rejectionOf } = makeZeroWithMembers();

describe("server mutations", () => {
  it.effect("the Zero callback uses the caller's Clock for Invite creation and expiry", () =>
    Effect.gen(function* () {
      const now = 1_700_000_000_000;
      const id = "DDDDDDDDDDDDDDDDDDDDDD";
      const request = createInvite({ id });
      yield* TestClock.setTime(now);
      yield* mutateAs("owner", request);
      const { rows } = yield* Effect.promise(() =>
        client.query(
          "select created_at at time zone 'UTC' as created_at, expires_at from invite where id = $1",
          [id],
        ),
      );
      assert.deepEqual(rows, [
        {
          created_at: DateTime.toDateUtc(DateTime.makeUnsafe(now)),
          expires_at: DateTime.toDateUtc(DateTime.makeUnsafe(now + 86_400_000)),
        },
      ]);
    }),
  );

  it.effect("Invite rejections identify the Invite and only the Roles at fault", () =>
    Effect.gen(function* () {
      const inviteId = "FFFFFFFFFFFFFFFFFFFFFF";
      const inviteWith = (roleIds: ReadonlyArray<string>) =>
        createInvite({ id: inviteId, roleIds });

      const missingRole = yield* rejectionOf("mod", inviteWith(["viewers", "missing"]));
      assertSome(
        missingRole,
        Rejection.cases.MissingInviteRoles.make({ inviteId, roleIds: ["missing"] }),
      );

      const forbiddenRole = yield* rejectionOf("mod", inviteWith(["viewers", "admins"]));
      assertSome(
        forbiddenRole,
        Rejection.cases.InvalidInviteRoles.make({ inviteId, roleIds: ["admins"] }),
      );

      const existingId = "AAAAAAAAAAAAAAAAAAAAAA";
      const duplicateInvite = yield* rejectionOf("mod", createInvite({ id: existingId }));
      assertSome(duplicateInvite, Rejection.cases.DuplicateInvite.make({ inviteId: existingId }));
    }),
  );
});

describe("server queries", () => {
  it.effect("creating an Invite gives no right to revoke it or to keep seeing it", () =>
    Effect.gen(function* () {
      const inviteId = "RRRRRRRRRRRRRRRRRRRRRR";
      const revoke = mutators.invites.revoke({ id: inviteId });
      const refusal = Rejection.cases.CannotRevokeInvite.make({ inviteId });
      const listedForMod = Effect.gen(function* () {
        const userId = UserId.make("mod");
        const access = yield* loadAccess(zql, userId);
        const ctx = { location: "server", userId, access } as const;
        const invites = yield* Effect.promise(() =>
          zql.run(queries.invites.list.fn({ args: undefined, ctx })),
        );

        return Array.map(invites, ({ id }) => id);
      });
      yield* mutateAs("mod", createInvite({ id: inviteId }));

      const listedForCreator = yield* listedForMod;
      assert.include(listedForCreator, inviteId);
      const byCreator = yield* rejectionOf("mod", revoke);
      assertSome(byCreator, refusal);

      yield* mutateAs("owner", mutators.members.removeRole({ userId: "mod", roleId: "mods" }));
      const listedWithoutRole = yield* listedForMod;
      assert.deepEqual(listedWithoutRole, []);
      const withoutRole = yield* rejectionOf("mod", revoke);
      assertSome(withoutRole, refusal);
      yield* mutateAs("owner", mutators.members.addRole({ userId: "mod", roleId: "mods" }));

      const byOwner = yield* rejectionOf("owner", revoke);
      assertNone(byOwner);
      const repeated = yield* rejectionOf("owner", revoke);
      assertNone(repeated);
    }),
  );

  it.effect("the Invites list never includes the hash of an Invite's secret", () =>
    Effect.gen(function* () {
      const userId = UserId.make("viewer");
      const access = yield* loadAccess(zql, userId);
      const ctx = { location: "server", userId, access } as const;
      const invites = yield* Effect.promise(() =>
        zql.run(queries.invites.list.fn({ args: undefined, ctx })),
      );
      const listed = JSON.stringify(invites);
      assert.include(listed, "AAAAAAAAAAAAAAAAAAAAAA");
      assert.notInclude(listed, secretHashOf("AAAAAAAAAAAAAAAAAAAAAA"));
    }),
  );
});
