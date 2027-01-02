import { assert, describe, it } from "@effect/vitest";
import { assertNone, assertSome } from "@effect/vitest/utils";
import { Effect } from "effect";

import { MemberRemovalBlock, RoleChangeBlock, RoleGrantBlock } from "../src/members/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { Rejection } from "../src/rejection.ts";
import { createInvite, makeZeroWithMembers } from "./zero-with-members.ts";

const { client, mutateAs, mutateOnClient, rejectionOf } = makeZeroWithMembers();

describe("server mutations", () => {
  it.effect("Member rejections distinguish protected Roles, the Owner and self-removal", () =>
    Effect.gen(function* () {
      const assignment = { userId: "viewer", roleId: "everyone" };
      const everyoneRole = yield* rejectionOf("owner", mutators.members.addRole(assignment));
      assertSome(
        everyoneRole,
        Rejection.cases.CannotGiveRole.make({
          ...assignment,
          block: RoleGrantBlock.cases.EveryoneRole.make({}),
        }),
      );

      const protectedRole = { userId: "viewer", roleId: "mods" };
      const roleTooHigh = yield* rejectionOf("mod", mutators.members.removeRole(protectedRole));
      assertSome(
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
      assertSome(
        ownerRemoval,
        Rejection.cases.ProtectedMember.make({
          userId: "owner",
          block: MemberRemovalBlock.cases.Owner.make({}),
        }),
      );

      const selfRemoval = yield* rejectionOf("admin", mutators.members.remove({ userId: "admin" }));
      assertSome(
        selfRemoval,
        Rejection.cases.ProtectedMember.make({
          userId: "admin",
          block: MemberRemovalBlock.cases.Self.make({}),
        }),
      );
    }),
  );

  it.effect("a Role taken away no longer counts for the Member's next change", () =>
    Effect.gen(function* () {
      const invite = (id: string) => createInvite({ id });
      const beforeRemoval = yield* rejectionOf("mod", invite("BBBBBBBBBBBBBBBBBBBBBB"));
      assertNone(beforeRemoval);

      yield* mutateAs("owner", mutators.members.removeRole({ userId: "mod", roleId: "mods" }));
      const afterRemoval = yield* rejectionOf("mod", invite("CCCCCCCCCCCCCCCCCCCCCC"));
      assertSome(
        afterRemoval,
        Rejection.cases.CannotCreateInvite.make({ inviteId: "CCCCCCCCCCCCCCCCCCCCCC" }),
      );

      yield* mutateAs("owner", mutators.members.addRole({ userId: "mod", roleId: "mods" }));
    }),
  );

  it.effect("a removed Member's later mutations get nothing from @everyone", () =>
    Effect.gen(function* () {
      yield* Effect.promise(() =>
        client.exec(
          `insert into "user" (id, name, email) values ('leaving', 'Leaving', 'leaving@test')`,
        ),
      );
      yield* mutateAs(
        "owner",
        mutators.roles.update({
          id: "everyone",
          permissions: { added: ["role.create"], removed: [] },
        }),
      );
      try {
        const create = (id: string) => mutators.roles.create({ id, name: id });
        const whileMember = yield* rejectionOf("leaving", create("while-member"));
        assertNone(whileMember);

        yield* mutateAs("owner", mutators.members.remove({ userId: "leaving" }));
        const afterRemoval = yield* rejectionOf("leaving", create("after-removal"));
        assertSome(
          afterRemoval,
          Rejection.cases.CannotCreateRole.make({ roleId: "after-removal" }),
        );
      } finally {
        yield* mutateAs(
          "owner",
          mutators.roles.update({
            id: "everyone",
            permissions: { added: [], removed: ["role.create"] },
          }),
        );
      }
    }),
  );
});

describe("optimistic mutations", () => {
  it.effect("removing a Member deletes their Invites and keeps everyone else's", () =>
    Effect.gen(function* () {
      yield* Effect.promise(() =>
        client.exec(`
          insert into "user" (id, name, email) values ('inviter', 'Inviter', 'inviter@test');
          insert into invite (id, secret_hash, created_by_id) values
            ('FFFFFFFFFFFFFFFFFFFFFF', 'f', 'inviter'), ('GGGGGGGGGGGGGGGGGGGGGG', 'g', 'inviter'),
            ('HHHHHHHHHHHHHHHHHHHHHH', 'h', 'admin');
        `),
      );
      yield* mutateOnClient((client) =>
        mutators.members.remove.fn({ args: { userId: "inviter" }, ...client }),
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
