import { Array, Option, Schema, pipe } from "effect";

import { Permission, permissions, everyoneRoleId } from "@cs-grenade/contracts/access";

interface RoleRank {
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

export const permissionsOf = (role: {
  readonly rolePermissions: ReadonlyArray<{ readonly permission: string }>;
}): ReadonlyArray<Permission> =>
  pipe(
    role.rolePermissions,
    Array.map((granted) => granted.permission),
    Array.filter(isPermission),
  );

export interface Access {
  readonly userID: string;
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

export const effectivePermissions = (granted: Iterable<Permission>): ReadonlySet<Permission> => {
  const held = new globalThis.Set<Permission>();
  const add = (permission: Permission) => {
    if (held.has(permission)) {
      return;
    }
    held.add(permission);
    for (const extra of implied[permission] ?? []) add(extra);
  };
  for (const permission of granted) {
    if (permission === "administrator") {
      return new globalThis.Set(permissions);
    }
    add(permission);
  }
  return held;
};

export const rankOf = (roles: Iterable<RoleRank>): number => {
  return Array.reduce(roles, 0, (rank, role) => Math.max(rank, role.rank));
};

export const resolveAccess = (input: {
  readonly userID: string;
  readonly ownerID: Option.Option<string>;
  readonly roles: ReadonlyArray<RoleGrant>;
}): Access => {
  return accessForMember({
    userID: input.userID,
    isOwner: Option.contains(input.ownerID, input.userID),
    roles: input.roles,
  });
};

export interface MemberRank {
  readonly userID: string;
  readonly isOwner: boolean;
  readonly rank: number;
}

export const memberRankOf = ({
  userID,
  isOwner,
  roles,
}: {
  readonly userID: string;
  readonly isOwner: boolean;
  readonly roles: Iterable<RoleRank>;
}): MemberRank => ({
  userID,
  isOwner,
  rank: isOwner ? globalThis.Number.POSITIVE_INFINITY : rankOf(roles),
});

export const accessForMember = ({
  userID,
  isOwner,
  roles,
}: {
  readonly userID: string;
  readonly isOwner: boolean;
  readonly roles: ReadonlyArray<RoleGrant>;
}): Access => {
  return {
    ...memberRankOf({ userID, isOwner, roles }),
    permissions: isOwner
      ? new globalThis.Set(permissions)
      : effectivePermissions(Array.flatMap(roles, (role) => role.permissions)),
  };
};

export const can = (access: Access, permission: Permission): boolean =>
  access.permissions.has(permission);

export const outranksRole = (access: Access, role: RoleRank): boolean => role.rank < access.rank;

export const outranksMember = (access: Access, member: MemberRank): boolean =>
  !member.isOwner && (access.isOwner || member.rank < access.rank);

export const holdsPermissionsOf = (access: Access, role: RolePermissions): boolean =>
  Array.every(role.permissions, (permission) => can(access, permission));

export const roleChangeBlock = (
  access: Access,
  { member, role }: { readonly member: MemberRank; readonly role: RankedRole },
) => {
  if (role.id === everyoneRoleId) return { _tag: "EveryoneRole" } as const;
  if (!outranksRole(access, role)) return { _tag: "RoleTooHigh" } as const;
  if (member.userID !== access.userID && !outranksMember(access, member)) {
    return member.isOwner ? ({ _tag: "Owner" } as const) : ({ _tag: "MemberTooHigh" } as const);
  }
  return undefined;
};

export const roleGrantBlock = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RoleGrant },
) =>
  roleChangeBlock(access, assignment) ??
  (holdsPermissionsOf(access, assignment.role)
    ? undefined
    : ({ _tag: "MissingPermissions" } as const));

export const canTakeRole = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RankedRole },
): boolean => can(access, "member.update") && roleChangeBlock(access, assignment) === undefined;

export const canGiveRole = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RoleGrant },
): boolean => can(access, "member.update") && roleGrantBlock(access, assignment) === undefined;

export const canGiveRoleByInvite = (access: Access, role: RoleGrant): boolean =>
  can(access, "member.update") &&
  role.id !== everyoneRoleId &&
  outranksRole(access, role) &&
  holdsPermissionsOf(access, role);

export const memberRemovalBlock = (access: Access, member: MemberRank) => {
  if (member.isOwner) return { _tag: "Owner" } as const;
  if (member.userID === access.userID) return { _tag: "Self" } as const;
  if (!outranksMember(access, member)) return { _tag: "MemberTooHigh" } as const;
  return undefined;
};

export const canRemoveMember = (access: Access, member: MemberRank): boolean =>
  can(access, "member.delete") && memberRemovalBlock(access, member) === undefined;

export const canChangePermissions = (
  access: Access,
  {
    before,
    after,
  }: { readonly before: ReadonlyArray<Permission>; readonly after: ReadonlyArray<Permission> },
): boolean => {
  const previous = new globalThis.Set(before);
  const next = new globalThis.Set(after);
  const changed = Array.filter(
    [...previous, ...next],
    (permission) => previous.has(permission) !== next.has(permission),
  );
  return Array.every(changed, (permission) => can(access, permission));
};

export const canEditRole = (access: Access, role: RoleRank): boolean =>
  can(access, "role.update") && outranksRole(access, role);

export const canDeleteRole = (access: Access, role: RankedRole): boolean =>
  can(access, "role.delete") && role.id !== everyoneRoleId && outranksRole(access, role);
