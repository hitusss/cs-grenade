import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { InviteStatus, inviteStatusOf } from "@/features/invites/invite-status";

const now = 1000;

const statusOf = (
  expiresAt: number,
  { currentTime = Option.some(now) }: { readonly currentTime?: Option.Option<number> } = {},
) =>
  inviteStatusOf(
    { createdById: "creator", expiresAt, inviteRoles: [] },
    { now: currentTime, creators: { accessOf: () => Option.none(), roles: [] } },
  );

test("an Invite expires at its expiry time, not before", () => {
  expect(statusOf(now)).toEqual(InviteStatus.Expired());
  expect(statusOf(now + 1)).toEqual(InviteStatus.Open());
});

test("an Invite isn't called expired before the clock is read", () => {
  expect(statusOf(0, { currentTime: Option.none() })).toEqual(InviteStatus.Open());
});
