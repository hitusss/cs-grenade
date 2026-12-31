import { Array, Option, Schema, pipe } from "effect";

import { Permission, permissions } from "@cs-grenade/contracts/access";

export interface RoleRank {
  readonly rank: number;
}

export interface RankedRole extends RoleRank {
  readonly id: string;
}

interface RolePermissions {
  readonly permissions: ReadonlyArray<Permission>;
}

export interface RoleGrant extends RankedRole, RolePermissions {}

const isPermission = Schema.is(Permission);

interface StoredPermissions {
  readonly rolePermissions: ReadonlyArray<{ readonly permission: string }>;
}

export const permissionsOf = (role: StoredPermissions): ReadonlyArray<Permission> =>
  pipe(
    role.rolePermissions,
    Array.map((granted) => granted.permission),
    Array.filter(isPermission),
  );

export const roleGrantOf = (role: RankedRole & StoredPermissions): RoleGrant => ({
  id: role.id,
  rank: role.rank,
  permissions: permissionsOf(role),
});

export interface Access {
  readonly userId: string;
  readonly isOwner: boolean;
  readonly permissions: ReadonlySet<Permission>;
  readonly rank: number;
}

const implied: Partial<globalThis.Record<Permission, ReadonlyArray<Permission>>> = {
  "member.update": ["member.read", "role.read"],
  "member.delete": ["member.read"],
  "role.create": ["role.read"],
  "role.update": ["role.read"],
  "role.delete": ["role.read"],
  "invite.create": ["invite.read"],
  "invite.delete": ["invite.read"],
  "map.create": ["map.read"],
  "map.update": ["map.read"],
  "map.delete": ["map.read"],
  "tactic.read": ["grenadeLineup.read"],
  "tactic.create": ["tactic.read"],
  "tactic.update": ["tactic.read"],
  "tactic.delete": ["tactic.read"],
  "grenadeLineup.read": ["map.read"],
  "grenadeLineup.create": ["grenadeLineup.read"],
  "grenadeLineup.update": ["grenadeLineup.read"],
  "grenadeLineup.delete": ["grenadeLineup.read"],
};

const withImplied = (permission: Permission): ReadonlyArray<Permission> => [
  permission,
  ...Array.flatMap(implied[permission] ?? [], withImplied),
];

export const effectivePermissions = (
  granted: globalThis.Iterable<Permission>,
): ReadonlySet<Permission> => {
  const held = Array.fromIterable(granted);

  return new globalThis.Set(
    Array.contains(held, "administrator") ? permissions : Array.flatMap(held, withImplied),
  );
};

export const permissionsImplying = (
  permission: Permission,
  granted: ReadonlyArray<Permission>,
): ReadonlyArray<Permission> => {
  if (Array.contains(granted, "administrator")) {
    return permission === "administrator" ? [] : ["administrator"];
  }

  return Array.filter(effectivePermissions(granted), (held) =>
    Array.contains(implied[held] ?? [], permission),
  );
};

export const rankOf = (roles: globalThis.Iterable<RoleRank>): number =>
  Array.reduce(roles, 0, (rank, role) => Math.max(rank, role.rank));

export const resolveAccess = (input: {
  readonly userId: string;
  readonly ownerId: Option.Option<string>;
  readonly roles: ReadonlyArray<RoleGrant>;
}): Access =>
  accessOf({
    userId: input.userId,
    isOwner: Option.contains(input.ownerId, input.userId),
    roles: input.roles,
  });

export interface MemberRank {
  readonly userId: string;
  readonly isOwner: boolean;
  readonly rank: number;
}

export const memberRankOf = ({
  userId,
  isOwner,
  roles,
}: {
  readonly userId: string;
  readonly isOwner: boolean;
  readonly roles: globalThis.Iterable<RoleRank>;
}): MemberRank => ({
  userId,
  isOwner,
  rank: isOwner ? globalThis.Number.POSITIVE_INFINITY : rankOf(roles),
});

export const accessOf = ({
  userId,
  isOwner,
  roles,
}: {
  readonly userId: string;
  readonly isOwner: boolean;
  readonly roles: ReadonlyArray<RoleGrant>;
}): Access => ({
  ...memberRankOf({ userId, isOwner, roles }),
  permissions: isOwner
    ? new globalThis.Set(permissions)
    : effectivePermissions(Array.flatMap(roles, (role) => role.permissions)),
});

export const can = (access: Access, permission: Permission): boolean =>
  access.permissions.has(permission);

export const outranksRole = (access: Access, role: RoleRank): boolean => role.rank < access.rank;

export const outranksMember = (access: Access, member: MemberRank): boolean =>
  !member.isOwner && (access.isOwner || member.rank < access.rank);

export const holdsPermissionsOf = (access: Access, role: RolePermissions): boolean =>
  Array.every(role.permissions, (permission) => can(access, permission));
