import type { Permission } from "@cs-grenade/contracts/access";

import { Array, Option } from "effect";
import { expect, test } from "vite-plus/test";

import { InviteBlock, resolveAccess } from "@cs-grenade/sync";

import { InviteStatus, inviteStatusOf } from "@/features/invites/invite-status";

const now = 1000;

const roleWith = (permission: Permission, rank: number) => ({
  id: permission,
  name: permission,
  color: null,
  rank,
  createdAt: 0,
  updatedAt: 0,
  rolePermissions: [{ roleId: permission, permission }],
});

const manageMaps = roleWith("map.create", 1);

const statusOf = ({
  creatorPermissions = ["invite.create"],
  expiresAt = null,
  currentTime = Option.some(now),
  knowsCreator = true,
}: {
  readonly creatorPermissions?: ReadonlyArray<Permission>;
  readonly expiresAt?: number | null;
  readonly currentTime?: Option.Option<number>;
  readonly knowsCreator?: boolean;
} = {}) =>
  inviteStatusOf(
    { createdById: "creator", expiresAt, inviteRoles: [{ role: manageMaps }] },
    {
      now: currentTime,
      creators: {
        accessOf: (userId) =>
          knowsCreator
            ? Option.some(
                resolveAccess({
                  userId,
                  ownerId: Option.none(),
                  roles: [{ id: "manager", rank: 2, permissions: creatorPermissions }],
                }),
              )
            : Option.none(),
        roles: Array.of(manageMaps),
      },
    },
  );

const allowed: ReadonlyArray<Permission> = ["invite.create", "member.update", "map.create"];

test("an Invite is open while its creator can still give its Roles", () => {
  expect(statusOf({ creatorPermissions: allowed })).toEqual(InviteStatus.Open());
});

test("an Invite expires at its expiry time, not before", () => {
  const expiringAt = (expiresAt: number) => statusOf({ creatorPermissions: allowed, expiresAt });

  expect(expiringAt(now)).toEqual(InviteStatus.Expired());
  expect(expiringAt(now + 1)).toEqual(InviteStatus.Open());
});

test("an Invite isn't called expired before the clock is read", () => {
  expect(
    statusOf({ creatorPermissions: allowed, expiresAt: 0, currentTime: Option.none() }),
  ).toEqual(InviteStatus.Open());
});

test("an Invite is blocked once its creator can't create Invites", () => {
  expect(statusOf({ creatorPermissions: ["map.create"] })).toEqual(
    InviteStatus.Blocked({ block: InviteBlock.cases.CannotCreateInvites.make({}) }),
  );
});

test("an Invite is blocked once its creator can't give its Roles", () => {
  expect(statusOf({ creatorPermissions: ["invite.create"] })).toEqual(
    InviteStatus.Blocked({ block: InviteBlock.cases.CannotGiveRoles.make({}) }),
  );
});

test("an Invite whose creator hasn't loaded shows as open", () => {
  expect(statusOf({ knowsCreator: false })).toEqual(InviteStatus.Open());
});
