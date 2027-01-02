import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { resolveAccess } from "@cs-grenade/sync";

import { memberControlsOf } from "@/features/members/member-controls";
import { supportRole } from "./support-role";

const owner = resolveAccess({ userId: "owner", ownerId: Option.some("owner"), roles: [] });

test("excludes held Roles and never offers Ownership Transfer to the Owner", () => {
  const controls = memberControlsOf(owner, {
    ownerId: Option.some("owner"),
    member: { id: "owner", memberRoles: [{ role: supportRole }] },
    roles: [supportRole],
  });
  expect(controls.assignable).toEqual([]);
  expect(controls.canRemoveMember).toBe(false);
  expect(controls.canTransferOwnership).toBe(false);
});
