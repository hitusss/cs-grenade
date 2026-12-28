import { Array, Option, Schema, pipe } from "effect";

import { Permission, permissions, everyoneRoleId } from "@cs-grenade/contracts/access";

import { MemberRemovalBlock, RoleChangeBlock, RoleGrantBlock } from "../members/rejections.ts";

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
  readonly userID: string;
  readonly ownerID: Option.Option<string>;
  readonly roles: ReadonlyArray<RoleGrant>;
}): Access =>
  accessForMember({
    userID: input.userID,
    isOwner: Option.contains(input.ownerID, input.userID),
    roles: input.roles,
  });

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
  readonly roles: globalThis.Iterable<RoleRank>;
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
}): Access => ({
  ...memberRankOf({ userID, isOwner, roles }),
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

export const roleChangeBlock = (
  access: Access,
  { member, role }: { readonly member: MemberRank; readonly role: RankedRole },
): Option.Option<RoleChangeBlock> => {
  if (role.id === everyoneRoleId) {
    return Option.some(RoleChangeBlock.cases.EveryoneRole.make({}));
  }

  if (!outranksRole(access, role)) {
    return Option.some(RoleChangeBlock.cases.RoleTooHigh.make({}));
  }

  if (member.userID !== access.userID && !outranksMember(access, member)) {
    return Option.some(
      member.isOwner
        ? RoleChangeBlock.cases.Owner.make({})
        : RoleChangeBlock.cases.MemberTooHigh.make({}),
    );
  }

  return Option.none();
};

export const roleGrantBlock = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RoleGrant },
): Option.Option<RoleGrantBlock> =>
  Option.orElse(roleChangeBlock(access, assignment), () =>
    holdsPermissionsOf(access, assignment.role)
      ? Option.none()
      : Option.some(RoleGrantBlock.cases.MissingPermissions.make({})),
  );

export const canTakeRole = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RankedRole },
): boolean => can(access, "member.update") && Option.isNone(roleChangeBlock(access, assignment));

export const canGiveRole = (
  access: Access,
  assignment: { readonly member: MemberRank; readonly role: RoleGrant },
): boolean => can(access, "member.update") && Option.isNone(roleGrantBlock(access, assignment));

export const canGiveRoleByInvite = (access: Access, role: RoleGrant): boolean =>
  can(access, "member.update") &&
  role.id !== everyoneRoleId &&
  outranksRole(access, role) &&
  holdsPermissionsOf(access, role);

export const memberRemovalBlock = (
  access: Access,
  member: MemberRank,
): Option.Option<MemberRemovalBlock> => {
  if (member.isOwner) {
    return Option.some(MemberRemovalBlock.cases.Owner.make({}));
  }

  if (member.userID === access.userID) {
    return Option.some(MemberRemovalBlock.cases.Self.make({}));
  }

  if (!outranksMember(access, member)) {
    return Option.some(MemberRemovalBlock.cases.MemberTooHigh.make({}));
  }

  return Option.none();
};

export const canRemoveMember = (access: Access, member: MemberRank): boolean =>
  can(access, "member.delete") && Option.isNone(memberRemovalBlock(access, member));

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
