import * as Schema from "effect/Schema";

import {
  everyoneRoleId,
  Permission,
  permissions,
  ranksOf,
  type RoleIdsHighestFirst,
} from "@cs-grenade/contracts/access";

export interface RoleGrant {
  readonly id: string;
  readonly rank: number;
  readonly permissions: ReadonlyArray<Permission>;
}

const isPermission = Schema.is(Permission);

export const permissionsOf = (role: {
  readonly rolePermissions: ReadonlyArray<{ readonly permission: string }>;
}): ReadonlyArray<Permission> =>
  role.rolePermissions.map((granted) => granted.permission).filter(isPermission);

export interface Access {
  readonly userID: string;
  readonly isOwner: boolean;
  readonly permissions: ReadonlySet<Permission>;
  readonly rank: number;
}

const implied: Partial<Record<Permission, ReadonlyArray<Permission>>> = {
  "member.update": ["member.read", "role.read"],
  "member.delete": ["member.read"],
  "role.create": ["role.read"],
  "role.update": ["role.read"],
  "role.delete": ["role.read"],
  "invite.delete": ["invite.read"],
  "map.create": ["map.read"],
  "map.update": ["map.read"],
  "map.delete": ["map.read"],
  // Grenade Lineups sit on Maps, so seeing them means seeing the Maps too.
  "grenadeLineup.read": ["map.read"],
  "grenadeLineup.create": ["grenadeLineup.read"],
  "grenadeLineup.update": ["grenadeLineup.read"],
  "grenadeLineup.delete": ["grenadeLineup.read"],
};

/** The Permissions granted, with those they imply, and those those imply, and so on. */
export const effectivePermissions = (granted: Iterable<Permission>): ReadonlySet<Permission> => {
  const held = new Set<Permission>();
  const add = (permission: Permission) => {
    if (held.has(permission)) return;
    held.add(permission);
    for (const extra of implied[permission] ?? []) add(extra);
  };
  for (const permission of granted) {
    if (permission === "administrator") return new Set(permissions);
    add(permission);
  }
  return held;
};

export const rankOf = (roles: Iterable<Pick<RoleGrant, "rank">>): number => {
  let rank = 0;
  for (const role of roles) rank = Math.max(rank, role.rank);
  return rank;
};

export const resolveAccess = (input: {
  readonly userID: string;
  readonly ownerID: string | undefined;
  readonly roles: ReadonlyArray<RoleGrant>;
}): Access => {
  const isOwner = input.ownerID !== undefined && input.ownerID === input.userID;
  return {
    userID: input.userID,
    isOwner,
    permissions: isOwner
      ? new Set(permissions)
      : effectivePermissions(input.roles.flatMap((role) => role.permissions)),
    rank: isOwner ? Number.POSITIVE_INFINITY : rankOf(input.roles),
  };
};

export const can = (access: Access, permission: Permission): boolean =>
  access.permissions.has(permission);

export const outranksRole = (access: Access, role: Pick<RoleGrant, "rank">): boolean =>
  role.rank < access.rank;

export interface MemberRank {
  readonly userID: string;
  readonly isOwner: boolean;
  readonly rank: number;
}

export const outranksMember = (access: Access, member: MemberRank): boolean =>
  !member.isOwner && (access.isOwner || member.rank < access.rank);

export const holdsPermissionsOf = (access: Access, role: Pick<RoleGrant, "permissions">): boolean =>
  role.permissions.every((permission) => can(access, permission));

export const canTakeRole = (
  access: Access,
  member: MemberRank,
  role: Pick<RoleGrant, "id" | "rank">,
): boolean =>
  can(access, "member.update") &&
  role.id !== everyoneRoleId &&
  outranksRole(access, role) &&
  (member.userID === access.userID || outranksMember(access, member));

export const canGiveRole = (access: Access, member: MemberRank, role: RoleGrant): boolean =>
  canTakeRole(access, member, role) && holdsPermissionsOf(access, role);

export const canGiveRoleByInvite = (access: Access, role: RoleGrant): boolean =>
  can(access, "member.update") &&
  role.id !== everyoneRoleId &&
  outranksRole(access, role) &&
  holdsPermissionsOf(access, role);

export const canRemoveMember = (access: Access, member: MemberRank): boolean =>
  can(access, "member.delete") && member.userID !== access.userID && outranksMember(access, member);

export const canChangePermissions = (
  access: Access,
  before: ReadonlyArray<Permission>,
  after: ReadonlyArray<Permission>,
): boolean => {
  const previous = new Set(before);
  const next = new Set(after);
  const changed = [...previous, ...next].filter(
    (permission) => previous.has(permission) !== next.has(permission),
  );
  return changed.every((permission) => can(access, permission));
};

export const canEditRole = (access: Access, role: Pick<RoleGrant, "rank">): boolean =>
  can(access, "role.update") && outranksRole(access, role);

export const canDeleteRole = (access: Access, role: Pick<RoleGrant, "id" | "rank">): boolean =>
  can(access, "role.delete") && role.id !== everyoneRoleId && outranksRole(access, role);

export type Reorder =
  | { readonly _tag: "Reordered"; readonly ranks: ReadonlyArray<{ id: string; rank: number }> }
  | { readonly _tag: "NotAllowed" }
  | { readonly _tag: "OutOfDate" }
  | { readonly _tag: "MovesHigherRole" };

export const reorderRoles = (
  access: Access,
  current: ReadonlyArray<Pick<RoleGrant, "id" | "rank">>,
  order: RoleIdsHighestFirst,
): Reorder => {
  if (!can(access, "role.update")) return { _tag: "NotAllowed" };
  const ranked = current
    .filter((role) => role.id !== everyoneRoleId)
    .sort((a, b) => b.rank - a.rank);
  const known = new Set(ranked.map((role) => role.id));
  const sameRoles =
    ranked.length === order.length &&
    new Set(order).size === order.length &&
    order.every((id) => known.has(id));
  if (!sameRoles) return { _tag: "OutOfDate" };
  const fixed = ranked.every(
    (role, index) => outranksRole(access, role) || order[index] === role.id,
  );
  if (!fixed) return { _tag: "MovesHigherRole" };
  return { _tag: "Reordered", ranks: ranksOf(order) };
};
