import type { Permission } from "@cs-grenade/contracts/access";
import type { UserId } from "@cs-grenade/contracts/auth";
import type { RoleGrant } from "../src/access/access.ts";
import type { loadAccess } from "../src/access/load-access.ts";
import type { Request } from "./zero.ts";

import { afterAll, assert, beforeAll, describe, expect, it, test } from "@effect/vitest";
import { assertNone, assertSome } from "@effect/vitest/utils";
import { Array, Effect, Match, Option, Order, pipe, Predicate, Record } from "effect";

import { permissions } from "@cs-grenade/contracts/access";
import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { InviteSecretHash } from "@cs-grenade/contracts/invites";
import { RadarId } from "@cs-grenade/contracts/maps";

import { can } from "../src/access/access.ts";
import { canDeleteMap } from "../src/maps/can-delete-map.ts";
import { MemberRemovalBlock, RoleChangeBlock, RoleGrantBlock } from "../src/members/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { zql as builder } from "../src/schema.ts";
import { makeZero, TransactionAborted } from "./zero.ts";

const {
  client,
  zql,
  mutate,
  mutateAs,
  rejectionOf,
  runTransaction,
  upload,
  mapUpdateRejectionOf,
  grenadeLineupWithMedia,
  serverContextOf,
} = makeZero();

const holderOf = (permission: Permission) => `holds ${permission}`;

const roles: ReadonlyArray<RoleGrant> = [
  { id: "low", rank: 1, permissions: [] },
  ...Array.map(permissions, (permission, index) => ({
    id: permission,
    rank: index + 2,
    permissions: [permission],
  })),
  {
    id: "moderators",
    rank: 101,
    permissions: ["member.update", "member.delete", "role.update", "role.delete", "invite.create"],
  },
  { id: "captains", rank: 102, permissions: [] },
  { id: "coaches", rank: 103, permissions: ["map.create"] },
];

const members = [
  { id: "owner", roleIds: [] },
  { id: "nobody", roleIds: [] },
  { id: "target", roleIds: ["low"] },
  { id: "moderator", roleIds: ["moderators"] },
  { id: "peer", roleIds: ["moderators"] },
  { id: "captain", roleIds: ["captains"] },
  { id: "coach", roleIds: ["coaches"] },
  { id: "admin", roleIds: ["administrator"] },
  ...Array.map(permissions, (permission) => ({ id: holderOf(permission), roleIds: [permission] })),
];

const insertAccess = Effect.promise(async () => {
  for (const { id } of members) {
    await client.query(`insert into "user" (id, name, email) values ($1, $1, $1)`, [id]);
  }

  await client.exec(`
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `);
  for (const role of roles) {
    await client.query(`insert into role (id, name, rank) values ($1, $1, $2)`, [
      role.id,
      role.rank,
    ]);
    for (const permission of role.permissions) {
      await client.query(`insert into role_permission (role_id, permission) values ($1, $2)`, [
        role.id,
        permission,
      ]);
    }
  }

  for (const { id, roleIds } of members) {
    for (const roleId of roleIds) {
      await client.query(`insert into member_role (user_id, role_id) values ($1, $2)`, [
        id,
        roleId,
      ]);
    }
  }
});

const secretHash = (digit: string) => InviteSecretHash.make(digit.repeat(64));

const storedInviteId = "AAAAAAAAAAAAAAAAAAAAAA";
const newInviteId = "BBBBBBBBBBBBBBBBBBBBBB";

const mapArgs = (id: string) => ({
  id,
  name: id,
  logoMediaId: upload("mapLogo"),
  radars: [{ id: `${id}-main`, name: "Main", imageMediaId: upload("radar") }],
});

interface ContentOnMap {
  readonly id: string;
  readonly mapId: string;
}

const grenadeLineupOn = ({ id, mapId }: ContentOnMap) =>
  grenadeLineupWithMedia(id, {
    landingSpot: LandingSpotChoice.cases.New.make({
      id: LandingSpotId.make(`${id}-spot`),
      radarId: RadarId.make(`${mapId}-main`),
      name: "Window",
      x: 0.5,
      y: 0.5,
    }),
  });

const tacticOn = ({ id, mapId }: ContentOnMap) => ({
  id,
  mapId,
  name: "Execute",
  side: "t" as const,
  description: null,
  drawings: [],
  grenadeLineupIds: [],
});

beforeAll(() =>
  Effect.gen(function* () {
    yield* insertAccess;
    yield* mutate(mutators.maps.create(mapArgs("mirage")));
    yield* mutate(mutators.maps.create(mapArgs("empty")));
    yield* mutate(
      mutators.grenadeLineups.create(grenadeLineupOn({ id: "smoke", mapId: "mirage" })),
    );
    yield* mutate(
      mutators.tactics.create({
        ...tacticOn({ id: "execute", mapId: "mirage" }),
        grenadeLineupIds: ["smoke"],
      }),
    );
    yield* mutate(
      mutators.invites.create({
        id: storedInviteId,
        secretHash: secretHash("a"),
        lifetime: "never",
        roleIds: [],
      }),
    );
  }),
);

afterAll(() => client.close());

interface GuardedMutation {
  readonly allowedBy: Option.Option<Permission>;
  readonly refusal: Rejection["_tag"];
  readonly request: () => Request;
}

const allowedBy = (
  permission: Permission,
  { refusal, request }: Pick<GuardedMutation, "refusal" | "request">,
): GuardedMutation => ({ allowedBy: Option.some(permission), refusal, request });

const highestFirst = pipe(
  roles,
  Array.sortWith((role) => role.rank, Order.flip(Order.Number)),
  Array.map((role) => role.id),
);

const guardedMutations: globalThis.Record<string, GuardedMutation> = {
  "roles.create": allowedBy("role.create", {
    refusal: "CannotCreateRole",
    request: () => mutators.roles.create({ id: "new", name: "New" }),
  }),
  "roles.update": allowedBy("role.update", {
    refusal: "CannotEditRole",
    request: () => mutators.roles.update({ id: "low", name: "Renamed" }),
  }),
  "roles.delete": allowedBy("role.delete", {
    refusal: "CannotDeleteRole",
    request: () => mutators.roles.delete({ id: "low" }),
  }),
  "roles.reorder": allowedBy("role.update", {
    refusal: "CannotReorderRoles",
    request: () => mutators.roles.reorder({ order: highestFirst }),
  }),
  "members.addRole": allowedBy("member.update", {
    refusal: "CannotManageRoles",
    request: () => mutators.members.addRole({ userId: "nobody", roleId: "low" }),
  }),
  "members.removeRole": allowedBy("member.update", {
    refusal: "CannotManageRoles",
    request: () => mutators.members.removeRole({ userId: "target", roleId: "low" }),
  }),
  "members.remove": allowedBy("member.delete", {
    refusal: "CannotRemoveMembers",
    request: () => mutators.members.remove({ userId: "target" }),
  }),
  "invites.create": allowedBy("invite.create", {
    refusal: "CannotCreateInvite",
    request: () =>
      mutators.invites.create({
        id: newInviteId,
        secretHash: secretHash("b"),
        lifetime: "never",
        roleIds: [],
      }),
  }),
  "invites.revoke": allowedBy("invite.delete", {
    refusal: "CannotRevokeInvite",
    request: () => mutators.invites.revoke({ id: storedInviteId }),
  }),
  "maps.create": allowedBy("map.create", {
    refusal: "CannotCreateMap",
    request: () => mutators.maps.create(mapArgs("new")),
  }),
  "maps.update": allowedBy("map.update", {
    refusal: "CannotEditMap",
    request: () => mutators.maps.update({ ...mapArgs("empty"), expectedVersion: 1 }),
  }),
  "maps.delete": allowedBy("map.delete", {
    refusal: "CannotDeleteMap",
    request: () => mutators.maps.delete({ id: "empty" }),
  }),
  "grenadeLineups.create": allowedBy("grenadeLineup.create", {
    refusal: "CannotCreateGrenadeLineup",
    request: () => mutators.grenadeLineups.create(grenadeLineupOn({ id: "new", mapId: "mirage" })),
  }),
  "grenadeLineups.update": allowedBy("grenadeLineup.update", {
    refusal: "CannotEditGrenadeLineup",
    request: () =>
      mutators.grenadeLineups.update({
        ...grenadeLineupWithMedia("smoke", {
          landingSpot: LandingSpotChoice.cases.Existing.make({
            id: LandingSpotId.make("smoke-spot"),
          }),
        }),
        expectedVersion: 1,
      }),
  }),
  "grenadeLineups.delete": allowedBy("grenadeLineup.delete", {
    refusal: "CannotDeleteGrenadeLineup",
    request: () => mutators.grenadeLineups.delete({ id: "smoke" }),
  }),
  "tactics.create": allowedBy("tactic.create", {
    refusal: "CannotCreateTactic",
    request: () => mutators.tactics.create(tacticOn({ id: "new", mapId: "mirage" })),
  }),
  "tactics.update": allowedBy("tactic.update", {
    refusal: "CannotEditTactic",
    request: () =>
      mutators.tactics.update({
        ...tacticOn({ id: "execute", mapId: "mirage" }),
        expectedVersion: 1,
      }),
  }),
  "tactics.delete": allowedBy("tactic.delete", {
    refusal: "CannotDeleteTactic",
    request: () => mutators.tactics.delete({ id: "execute" }),
  }),
  "ownership.transfer": {
    allowedBy: Option.none(),
    refusal: "OwnershipRequired",
    request: () => mutators.ownership.transfer({ userId: "target" }),
  },
};

const attempt = (userId: string, request: Request) =>
  runTransaction(userId, {
    request,
    afterMutation: async () => {
      throw new TransactionAborted();
    },
  }).pipe(
    Effect.flip,
    Effect.map((error) =>
      Match.value(error).pipe(
        Match.tag("MutationRejected", ({ reason }) => reason._tag),
        Match.tag("TransactionAborted", () => "allowed"),
        Match.orElse((unexpected) => unexpected.message),
      ),
    ),
  );

const isAllowed = (guard: Option.Option<Permission>, held: Permission) =>
  Option.exists(guard, (permission) => held === permission || held === "administrator");

const namesOf = (
  definitions: globalThis.Record<string, unknown>,
  isNamed: (value: unknown) => boolean,
) =>
  Array.flatMap(Record.toEntries(definitions), ([feature, operations]) =>
    Predicate.isObject(operations)
      ? pipe(
          Record.toEntries(operations),
          Array.filter(([, operation]) => isNamed(operation)),
          Array.map(([name]) => `${feature}.${name}`),
        )
      : [],
  );

describe("every mutation", () => {
  test("has a permission test", () => {
    const names = namesOf(mutators, (value) => typeof value === "function");

    expect(new globalThis.Set(names)).toEqual(new globalThis.Set(Record.keys(guardedMutations)));
  });

  it.effect.each(Record.toEntries(guardedMutations))(
    "%s needs its own Permission, whatever others a Member holds",
    ([, { allowedBy: guard, refusal, request }]) =>
      Effect.gen(function* () {
        const withoutPermissions = yield* attempt("nobody", request());
        assert.strictEqual(withoutPermissions, refusal);

        const asOwner = yield* attempt("owner", request());
        assert.strictEqual(asOwner, "allowed");

        for (const permission of permissions) {
          const outcome = yield* attempt(holderOf(permission), request());
          const expected = isAllowed(guard, permission) ? "allowed" : refusal;
          assert.strictEqual(outcome, expected, permission);
        }
      }),
    60_000,
  );
});

type Run = (ctx: {
  readonly location: "server";
  readonly userId: UserId;
  readonly access: Effect.Success<ReturnType<typeof loadAccess>>;
}) => Promise<unknown>;

const guardedQueries: globalThis.Record<
  string,
  { readonly readableWith: Permission; readonly run: Run }
> = {
  "roles.list": {
    readableWith: "role.read",
    run: (ctx) => zql.run(queries.roles.list.fn({ args: undefined, ctx })),
  },
  "members.list": {
    readableWith: "member.read",
    run: (ctx) => zql.run(queries.members.list.fn({ args: undefined, ctx })),
  },
  "members.byId": {
    readableWith: "member.read",
    run: (ctx) => zql.run(queries.members.byId.fn({ args: { id: "target" }, ctx })),
  },
  "invites.list": {
    readableWith: "invite.read",
    run: (ctx) => zql.run(queries.invites.list.fn({ args: undefined, ctx })),
  },
  "maps.list": {
    readableWith: "map.read",
    run: (ctx) => zql.run(queries.maps.list.fn({ args: undefined, ctx })),
  },
  "maps.byId": {
    readableWith: "map.read",
    run: (ctx) => zql.run(queries.maps.byId.fn({ args: { id: "mirage" }, ctx })),
  },
  "grenadeLineups.countsByThrowRadar": {
    readableWith: "grenadeLineup.read",
    run: (ctx) => zql.run(queries.grenadeLineups.countsByThrowRadar.fn({ args: undefined, ctx })),
  },
  "grenadeLineups.landingSpotsOfMap": {
    readableWith: "grenadeLineup.read",
    run: (ctx) =>
      zql.run(queries.grenadeLineups.landingSpotsOfMap.fn({ args: { mapId: "mirage" }, ctx })),
  },
  "grenadeLineups.list": {
    readableWith: "grenadeLineup.read",
    run: (ctx) => zql.run(queries.grenadeLineups.list.fn({ args: {}, ctx })),
  },
  "grenadeLineups.byId": {
    readableWith: "grenadeLineup.read",
    run: (ctx) => zql.run(queries.grenadeLineups.byId.fn({ args: { id: "smoke" }, ctx })),
  },
  "tactics.list": {
    readableWith: "tactic.read",
    run: (ctx) => zql.run(queries.tactics.list.fn({ args: {}, ctx })),
  },
  "tactics.ofMap": {
    readableWith: "tactic.read",
    run: (ctx) => zql.run(queries.tactics.ofMap.fn({ args: { mapId: "mirage" }, ctx })),
  },
  "tactics.linkingTo": {
    readableWith: "tactic.read",
    run: (ctx) =>
      zql.run(queries.tactics.linkingTo.fn({ args: { grenadeLineupId: "smoke" }, ctx })),
  },
  "tactics.byId": {
    readableWith: "tactic.read",
    run: (ctx) => zql.run(queries.tactics.byId.fn({ args: { id: "execute" }, ctx })),
  },
};

const isEmptyResult = (result: unknown) =>
  result === undefined || (Array.isArray(result) && Array.isArrayEmpty(result));

describe("every query", () => {
  test("has a permission test, except a Member's own access", () => {
    const names = namesOf(queries, (value) => typeof value === "function");

    expect(new globalThis.Set(names)).toEqual(
      new globalThis.Set([...Record.keys(guardedQueries), "access.instance", "access.viewerRoles"]),
    );
  });

  it.effect.each(Record.toEntries(guardedQueries))(
    "%s returns nothing without its view Permission",
    ([, { readableWith, run }]) =>
      Effect.gen(function* () {
        const readers = ["nobody", "owner", ...Array.map(permissions, holderOf)];
        for (const reader of readers) {
          const ctx = yield* serverContextOf(reader);
          const result = yield* Effect.promise(() => run(ctx));
          assert.strictEqual(!isEmptyResult(result), can(ctx.access, readableWith), reader);
        }
      }),
    60_000,
  );

  it.effect("members.byId shows Members their own Profile without member.read", () =>
    Effect.gen(function* () {
      const ctx = yield* serverContextOf("nobody");
      const profile = yield* Effect.promise(() =>
        zql.run(queries.members.byId.fn({ args: { id: "nobody" }, ctx })),
      );
      assert.strictEqual(profile?.id, "nobody");
    }),
  );
});

describe("Members manage only what is below their highest Role", () => {
  it.effect("Roles at or above it can't be edited or deleted", () =>
    Effect.gen(function* () {
      for (const roleId of ["moderators", "captains"]) {
        const edited = yield* rejectionOf(
          "moderator",
          mutators.roles.update({ id: roleId, name: "Taken over" }),
        );
        assertSome(edited, Rejection.cases.RoleTooHighToEdit.make({ roleId }));

        const deleted = yield* rejectionOf("moderator", mutators.roles.delete({ id: roleId }));
        assertSome(deleted, Rejection.cases.RoleTooHighToDelete.make({ roleId }));
      }
    }),
  );

  it.effect("Roles at or above it can't be moved", () =>
    Effect.gen(function* () {
      const order = Array.map(highestFirst, (id) =>
        Match.value(id).pipe(
          Match.when("moderators", () => "captains"),
          Match.when("captains", () => "moderators"),
          Match.orElse((other) => other),
        ),
      );

      const moved = yield* rejectionOf("moderator", mutators.roles.reorder({ order }));
      assertSome(moved, Rejection.cases.RoleTooHighToMove.make({}));
    }),
  );

  it.effect("Members at or above it can't be removed or have Roles changed", () =>
    Effect.gen(function* () {
      for (const userId of ["peer", "captain"]) {
        const removed = yield* rejectionOf("moderator", mutators.members.remove({ userId }));
        assertSome(
          removed,
          Rejection.cases.ProtectedMember.make({
            userId,
            block: MemberRemovalBlock.cases.MemberTooHigh.make({}),
          }),
        );

        const change = { userId, roleId: "low" };
        const given = yield* rejectionOf("moderator", mutators.members.addRole(change));
        assertSome(
          given,
          Rejection.cases.CannotGiveRole.make({
            ...change,
            block: RoleGrantBlock.cases.MemberTooHigh.make({}),
          }),
        );

        const taken = yield* rejectionOf("moderator", mutators.members.removeRole(change));
        assertSome(
          taken,
          Rejection.cases.CannotTakeRole.make({
            ...change,
            block: RoleChangeBlock.cases.MemberTooHigh.make({}),
          }),
        );
      }
    }),
  );

  it.effect("Administrator doesn't lift the limit", () =>
    Effect.gen(function* () {
      const edited = yield* rejectionOf(
        "admin",
        mutators.roles.update({ id: "captains", name: "Taken over" }),
      );
      assertSome(edited, Rejection.cases.RoleTooHighToEdit.make({ roleId: "captains" }));
    }),
  );
});

describe("nobody gives away Permissions they don't hold", () => {
  it.effect("not to a lower Role or @everyone", () =>
    Effect.gen(function* () {
      for (const roleId of ["low", "everyone"]) {
        const raised = yield* rejectionOf(
          "moderator",
          mutators.roles.update({
            id: roleId,
            permissions: { added: ["map.delete"], removed: [] },
          }),
        );
        assertSome(raised, Rejection.cases.CannotChangePermissions.make({ roleId }));
      }
    }),
  );

  it.effect("not to themselves, others or Invites through a Role", () =>
    Effect.gen(function* () {
      for (const userId of ["moderator", "nobody"]) {
        const promotion = { userId, roleId: "administrator" };
        const promoted = yield* rejectionOf("moderator", mutators.members.addRole(promotion));
        assertSome(
          promoted,
          Rejection.cases.CannotGiveRole.make({
            ...promotion,
            block: RoleGrantBlock.cases.MissingPermissions.make({}),
          }),
        );
      }

      const invited = yield* rejectionOf(
        "moderator",
        mutators.invites.create({
          id: newInviteId,
          secretHash: secretHash("c"),
          lifetime: "never",
          roleIds: ["administrator"],
        }),
      );
      assertSome(
        invited,
        Rejection.cases.InvalidInviteRoles.make({
          inviteId: newInviteId,
          roleIds: ["administrator"],
        }),
      );
    }),
  );
});

describe("deleting a Map", () => {
  const canDeleteInUI = Effect.fnUntraced(function* ({
    userId,
    mapId,
  }: {
    readonly userId: string;
    readonly mapId: string;
  }) {
    const { access } = yield* serverContextOf(userId);
    const map = yield* Effect.promise(() => zql.run(builder.map.where("id", mapId).one()));
    const tactics = yield* Effect.promise(() => zql.run(builder.tactic.where("mapId", mapId)));
    const grenadeLineups = yield* Effect.promise(() =>
      zql.run(
        builder.grenadeLineup.whereExists("landingSpot", (landingSpot) =>
          landingSpot.whereExists("radar", (radar) => radar.where("mapId", mapId)),
        ),
      ),
    );
    assert.isDefined(map);

    return canDeleteMap(access, { map, grenadeLineups, tactics });
  });

  it.effect("is offered exactly when the server allows it", () =>
    Effect.gen(function* () {
      yield* mutateAs("coach", mutators.maps.create(mapArgs("own")));

      for (const mapId of ["mirage", "empty", "own"]) {
        for (const { id: userId } of members) {
          const offered = yield* canDeleteInUI({ userId, mapId });
          const outcome = yield* attempt(userId, mutators.maps.delete({ id: mapId }));
          assert.strictEqual(offered, outcome === "allowed", `${userId} deletes ${mapId}`);
        }
      }

      const ownOffered = yield* canDeleteInUI({ userId: "coach", mapId: "own" });
      assert.isTrue(ownOffered);

      const protectedOffered = yield* canDeleteInUI({
        userId: holderOf("map.delete"),
        mapId: "mirage",
      });
      assert.isFalse(protectedOffered);
    }),
  );

  it.effect("names the content in the way only to Members who can view it", () =>
    Effect.gen(function* () {
      const conflict = { mapId: "own", name: "own" };
      const deletion = mutators.maps.delete({ id: "own" });
      yield* mutate(mutators.grenadeLineups.create(grenadeLineupOn({ id: "flash", mapId: "own" })));

      const hidden = yield* rejectionOf("coach", deletion);
      assertSome(hidden, Rejection.cases.MapHasProtectedContent.make(conflict));

      yield* mutate(
        mutators.roles.update({
          id: "coaches",
          permissions: { added: ["grenadeLineup.read"], removed: [] },
        }),
      );
      const visible = yield* rejectionOf("coach", deletion);
      assertSome(visible, Rejection.cases.MapHasProtectedGrenadeLineups.make(conflict));
    }),
  );

  it.effect("its creator can still edit it when it holds other Members' content", () =>
    Effect.gen(function* () {
      const renamed = yield* mapUpdateRejectionOf("coach", {
        id: "own",
        expectedVersion: 1,
        name: "Renamed",
      });
      assertNone(renamed);
    }),
  );
});

describe("Ownership Transfer", () => {
  it.effect("only the Owner starts it, and only to a Member", () =>
    Effect.gen(function* () {
      const byAdministrator = yield* rejectionOf(
        "admin",
        mutators.ownership.transfer({ userId: "admin" }),
      );
      assertSome(byAdministrator, Rejection.cases.OwnershipRequired.make({ userId: "admin" }));

      const toStranger = yield* rejectionOf(
        "owner",
        mutators.ownership.transfer({ userId: "stranger" }),
      );
      assertSome(toStranger, Rejection.cases.MissingMember.make({ userId: "stranger" }));
    }),
  );

  it.effect("hands over everything, so the previous Owner keeps only their Roles", () =>
    Effect.gen(function* () {
      yield* mutate(mutators.ownership.transfer({ userId: "target" }));

      const renamed = mutators.roles.update({ id: "captains", name: "Leaders" });
      const byPrevious = yield* rejectionOf("owner", renamed);
      assertSome(byPrevious, Rejection.cases.CannotEditRole.make({ roleId: "captains" }));

      const byNext = yield* rejectionOf("target", renamed);
      assertNone(byNext);

      const removal = yield* rejectionOf("admin", mutators.members.remove({ userId: "target" }));
      assertSome(
        removal,
        Rejection.cases.ProtectedMember.make({
          userId: "target",
          block: MemberRemovalBlock.cases.Owner.make({}),
        }),
      );
    }),
  );
});
