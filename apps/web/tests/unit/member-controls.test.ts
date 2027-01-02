import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { resolveAccess } from "@cs-grenade/sync";

import { memberControlsOf } from "@/features/members/member-controls";

const role = {
  id: "support",
  name: "Support",
  color: null,
  rank: 1,
  createdAt: 0,
  updatedAt: 0,
  rolePermissions: [],
};

const owner = resolveAccess({ userId: "owner", ownerId: Option.some("owner"), roles: [] });

test("excludes held Roles and never offers Ownership Transfer to the Owner", () => {
  const controls = memberControlsOf(owner, {
    ownerId: Option.some("owner"),
    member: { id: "owner", memberRoles: [{ role }] },
    roles: [role],
  });
  expect(controls.assignable).toEqual([]);
  expect(controls.canRemoveMember).toBe(false);
  expect(controls.canTransferOwnership).toBe(false);
});
