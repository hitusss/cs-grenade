import { Option, Schema } from "effect";
import { expect, test } from "vite-plus/test";

import {
  EditedRoleName,
  editRole,
  editsAfterSave,
  nextPermissionChangesOf,
  noPermissionChanges,
  type RoleEdits,
} from "@/features/roles/role-edits";

const role = {
  id: "support",
  name: "Support",
  color: null,
  rank: 1,
  createdAt: 0,
  updatedAt: 0,
  rolePermissions: [],
};

test("Role edits only submit changed fields and validate trimmed names", () => {
  expect(editRole(role, { name: " Support ", color: Option.some("#ffffff") }).changes).toEqual({
    color: "#ffffff",
  });
  expect(Schema.is(EditedRoleName)(" ")).toBe(false);
});

test("a confirmed save clears only the Role edits it contained", () => {
  const saved: RoleEdits = {
    name: "Coach",
    color: Option.some("#ffffff"),
    permissions: { added: ["map.read"], removed: ["tactic.read"] },
  };

  expect(editsAfterSave({ edits: saved, saved })).toEqual({});
  expect(editsAfterSave({ edits: { ...saved, name: "Analyst" }, saved })).toEqual({
    name: "Analyst",
  });
  expect(
    editsAfterSave({
      edits: {
        ...saved,
        permissions: { added: ["map.read", "member.read"], removed: ["tactic.read"] },
      },
      saved,
    }),
  ).toEqual({ permissions: { added: ["member.read"], removed: [] } });
  expect(editsAfterSave({ edits: { color: Option.none() }, saved: { name: "Coach" } })).toEqual({
    color: Option.none(),
  });
});

test("switching a Permission back to its saved state leaves nothing to save", () => {
  const savedPermissions = ["map.read"] as const;
  const added = nextPermissionChangesOf(noPermissionChanges, {
    permission: "tactic.read",
    on: true,
    saved: savedPermissions,
  });
  expect(added).toEqual({ added: ["tactic.read"], removed: [] });
  expect(
    nextPermissionChangesOf(added, {
      permission: "tactic.read",
      on: false,
      saved: savedPermissions,
    }),
  ).toEqual(noPermissionChanges);
});

test("editing a Role leaves out a stored Permission the app does not know", () => {
  const stored = {
    ...role,
    rolePermissions: [{ permission: "map.read" }, { permission: "grenade.fly" }],
  };

  expect(editRole(stored, {}).draft.permissions).toEqual(["map.read"]);
});
