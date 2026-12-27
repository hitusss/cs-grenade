import type { Permission } from "@cs-grenade/contracts/access";
import type { Access } from "@cs-grenade/sync";
import type { RoleChanges, RoleEdits } from "@/features/roles/role-edits";

import { Array } from "effect";
import { type ComponentProps, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { permissions } from "@cs-grenade/contracts/access";

import { RoleEditor } from "@/features/roles/role-editor";

import "@/styles.css";

const container = document.body.appendChild(document.createElement("div"));
let root = createRoot(container);

afterEach(() => {
  root.unmount();
  root = createRoot(container);
});

const owner: Access = {
  userID: "owner",
  isOwner: true,
  rank: globalThis.Number.POSITIVE_INFINITY,
  permissions: new globalThis.Set(permissions),
};

function EditableRole(props: Omit<ComponentProps<typeof RoleEditor>, "edits" | "onEdit">) {
  const [edits, setEdits] = useState<RoleEdits>({});

  return <RoleEditor {...props} edits={edits} onEdit={setEdits} />;
}

const renderEditor = (granted: ReadonlyArray<Permission>) => {
  const onSave = vi.fn((_changes: RoleChanges) => {});
  const role = {
    id: "players",
    name: "Players",
    color: null,
    rank: 1,
    updatedAt: null,
    rolePermissions: Array.map(granted, (permission) => ({ roleId: "players", permission })),
  };
  root.render(<EditableRole role={role} access={owner} onSave={onSave} onDelete={() => {}} />);

  return onSave;
};

const permissionSwitch = (name: string) => page.getByRole("switch", { name, exact: true });

test("a Permission that another one implies is shown as on, locked and explained", async () => {
  renderEditor(["tactic.read"]);

  for (const [label, reason] of [
    ["View Grenade Lineups", "Always on with View Tactics."],
    ["View Maps", "Always on with View Grenade Lineups."],
  ] as const) {
    const implied = permissionSwitch(label);
    await expect.element(implied).toBeChecked();
    await expect.element(implied).toBeDisabled();
    await expect.element(implied).toHaveAccessibleDescription(reason);
  }
});

test("switching off a Permission unlocks the ones it implied and saves none of them", async () => {
  const onSave = renderEditor(["tactic.read"]);
  await permissionSwitch("View Tactics").click();

  for (const label of ["View Grenade Lineups", "View Maps"]) {
    const unlocked = permissionSwitch(label);
    await expect.element(unlocked).not.toBeChecked();
    await expect.element(unlocked).toBeEnabled();
  }

  await page.getByRole("button", { name: "Save changes" }).click();
  expect(onSave).toHaveBeenCalledExactlyOnceWith({ permissions: [] });
});

test("Administrator turns on and locks every other Permission", async () => {
  renderEditor(["administrator"]);
  await expect.element(permissionSwitch("Administrator")).toBeEnabled();

  const lockedSwitches = page.getByRole("switch", { checked: true, disabled: true });
  expect(lockedSwitches.all()).toHaveLength(permissions.length - 1);
});
