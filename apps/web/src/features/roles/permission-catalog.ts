import type { Permission } from "@cs-grenade/contracts/access";

import { Array, Order, Record, pipe } from "effect";

import { permissions } from "@cs-grenade/contracts/access";

export interface PermissionInfo {
  readonly label: string;
  readonly description: string;
}

const group = <P extends Permission>(
  title: string,
  entries: globalThis.Record<P, PermissionInfo>,
) => Record.map(entries, (entry) => ({ ...entry, group: title }));

const info = {
  ...group("Members", {
    "member.read": {
      label: "View Members",
      description: "See every Member and the Roles they have.",
    },
    "member.update": {
      label: "Manage Member Roles",
      description:
        "Give Roles to and take them from Members. Only Roles below the Member's own highest Role.",
    },
    "member.delete": {
      label: "Remove Members",
      description: "Remove Members ranked below them. They'll need a new Invite to come back.",
    },
  }),
  ...group("Roles", {
    "role.read": {
      label: "View Roles",
      description: "See every Role and the Permissions it grants.",
    },
    "role.create": { label: "Create Roles", description: "Add new Roles." },
    "role.update": {
      label: "Edit Roles",
      description:
        "Rename, recolor, reorder and change Permissions of Roles below their highest Role.",
    },
    "role.delete": {
      label: "Delete Roles",
      description: "Delete Roles below their highest Role.",
    },
  }),
  ...group("Invites", {
    "invite.read": {
      label: "View Invites",
      description: "See every Invite, with the Member who created it and the Roles it gives.",
    },
    "invite.create": {
      label: "Create Invites",
      description: "Create single-use Invite links for new Members.",
    },
    "invite.delete": {
      label: "Revoke Invites",
      description: "Revoke any Invite, so its link stops working.",
    },
  }),
  ...group("Maps", {
    "map.read": { label: "View Maps", description: "See every Map and its Radars." },
    "map.create": {
      label: "Add Maps",
      description: "Add Maps with their logos and Radars, and edit and delete the ones they added.",
    },
    "map.update": {
      label: "Edit Maps",
      description: "Edit Maps added by anyone: their names, logos and Radars.",
    },
    "map.delete": {
      label: "Delete Maps",
      description:
        "Delete Maps added by anyone, together with their Radars. A Map's Grenade Lineups and Tactics go with it, so they also need to be able to delete those.",
    },
  }),
  ...group("Grenade Lineups", {
    "grenadeLineup.read": {
      label: "View Grenade Lineups",
      description: "See the Landing Spots on every Map and the Grenade Lineups thrown to them.",
    },
    "grenadeLineup.create": {
      label: "Add Grenade Lineups",
      description: "Add Grenade Lineups, and edit and delete the ones they added.",
    },
    "grenadeLineup.update": {
      label: "Edit Grenade Lineups",
      description: "Edit Grenade Lineups added by anyone.",
    },
    "grenadeLineup.delete": {
      label: "Delete Grenade Lineups",
      description: "Delete Grenade Lineups added by anyone. A Landing Spot goes with its last one.",
    },
  }),
  ...group("Tactics", {
    "tactic.read": {
      label: "View Tactics",
      description: "See Tactics and their Grenade Lineups on every Map.",
    },
    "tactic.create": {
      label: "Add Tactics",
      description: "Add Tactics to any Map, and edit and delete the ones they added.",
    },
    "tactic.update": {
      label: "Edit Tactics",
      description: "Edit Tactics added by anyone, including their drawings.",
    },
    "tactic.delete": { label: "Delete Tactics", description: "Delete Tactics added by anyone." },
  }),
  ...group("Advanced", {
    administrator: {
      label: "Administrator",
      description:
        "Grants every Permission. They still can only manage Roles and Members below their highest Role. Give it with care.",
    },
  }),
};

export const permissionLabelOf = (permission: Permission) => info[permission].label;

export const permissionGroups = pipe(
  permissions,
  Array.groupBy((permission) => info[permission].group),
  Record.toEntries,
  Array.sortWith(([title]) => title === "Advanced", Order.Boolean),
  Array.map(([title, group]) => ({
    title,
    permissions: Array.map(group, (permission) => ({ permission, ...info[permission] })),
  })),
);
