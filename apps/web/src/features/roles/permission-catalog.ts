import type { Permission } from "@cs-grenade/contracts";

export interface PermissionInfo {
  readonly permission: Permission;
  readonly label: string;
  readonly description: string;
}

export interface PermissionGroup {
  readonly title: string;
  readonly permissions: ReadonlyArray<PermissionInfo>;
}

export const permissionGroups: ReadonlyArray<PermissionGroup> = [
  {
    title: "Members",
    permissions: [
      {
        permission: "member.read",
        label: "View Members",
        description: "See every Member and the Roles they have.",
      },
      {
        permission: "member.update",
        label: "Manage Member Roles",
        description:
          "Give Roles to and take them from Members. Only Roles below the Member's own highest Role.",
      },
      {
        permission: "member.delete",
        label: "Remove Members",
        description: "Delete the accounts of Members ranked below them. They'll need a new Invite.",
      },
    ],
  },
  {
    title: "Roles",
    permissions: [
      {
        permission: "role.read",
        label: "View Roles",
        description: "See every Role and the Permissions it grants.",
      },
      { permission: "role.create", label: "Create Roles", description: "Add new Roles." },
      {
        permission: "role.update",
        label: "Edit Roles",
        description:
          "Rename, recolor, reorder and change Permissions of Roles below their highest Role.",
      },
      {
        permission: "role.delete",
        label: "Delete Roles",
        description: "Delete Roles below their highest Role.",
      },
    ],
  },
  {
    title: "Invites",
    permissions: [
      {
        permission: "invite.read",
        label: "View Invites",
        description: "See every Invite, not only their own.",
      },
      {
        permission: "invite.create",
        label: "Create Invites",
        description: "Create single-use Invite links for new Members.",
      },
      {
        permission: "invite.delete",
        label: "Revoke Invites",
        description: "Revoke Invites created by anyone. Everyone can revoke their own.",
      },
    ],
  },
  {
    title: "Maps",
    permissions: [
      {
        permission: "map.read",
        label: "View Maps",
        description: "See every Map and its Radars.",
      },
      {
        permission: "map.create",
        label: "Create Maps",
        description: "Add Maps with their logos and Radars.",
      },
      {
        permission: "map.update",
        label: "Edit Maps",
        description: "Rename Maps and change their logos and Radars.",
      },
      {
        permission: "map.delete",
        label: "Delete Maps",
        description:
          "Delete Maps together with their Radars. A Map's Grenade Lineups and Tactics go with it, so they also need to be able to delete those.",
      },
    ],
  },
  {
    title: "Grenade Lineups",
    permissions: [
      {
        permission: "grenadeLineup.read",
        label: "View Grenade Lineups",
        description: "See the Landing Spots on every Map and the Grenade Lineups thrown to them.",
      },
      {
        permission: "grenadeLineup.create",
        label: "Add Grenade Lineups",
        description: "Add Grenade Lineups, and edit and delete the ones they added.",
      },
      {
        permission: "grenadeLineup.update",
        label: "Edit Grenade Lineups",
        description: "Edit Grenade Lineups added by anyone.",
      },
      {
        permission: "grenadeLineup.delete",
        label: "Delete Grenade Lineups",
        description:
          "Delete Grenade Lineups added by anyone. A Landing Spot goes with its last one.",
      },
    ],
  },
  {
    title: "Tactics",
    permissions: [
      {
        permission: "tactic.read",
        label: "View Tactics",
        description: "See Tactics and their Grenade Lineups on every Map.",
      },
      {
        permission: "tactic.create",
        label: "Add Tactics",
        description: "Create Tactics on any Map.",
      },
      {
        permission: "tactic.update",
        label: "Edit Tactics",
        description: "Edit any Tactic, including its drawings.",
      },
      { permission: "tactic.delete", label: "Delete Tactics", description: "Delete any Tactic." },
    ],
  },
  {
    title: "Advanced",
    permissions: [
      {
        permission: "administrator",
        label: "Administrator",
        description:
          "Grants every Permission. They still can only manage Roles and Members below their highest Role. Give it with care.",
      },
    ],
  },
];
