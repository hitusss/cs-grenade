import type { Access, InviteBlock, Role, RoleWithPermissions } from "@cs-grenade/sync";

import { Array, Data, Option, pipe } from "effect";

import { inviteBlockOf, permissionsOf } from "@cs-grenade/sync";

import { assignedRolesOf } from "@/features/roles/assigned-roles";

export type InviteStatus = Data.TaggedEnum<{
  Open: {};
  Expired: {};
  Blocked: { readonly block: InviteBlock };
}>;
export const InviteStatus = Data.taggedEnum<InviteStatus>();

export interface InviteCreators {
  readonly accessOf: (creatorId: string) => Option.Option<Access>;
  readonly roles: ReadonlyArray<RoleWithPermissions>;
}

export const hasExpired = ({
  expiresAt,
  now,
}: {
  readonly expiresAt: Option.Option<number>;
  readonly now: Option.Option<number>;
}): boolean =>
  Option.exists(Option.all({ expiresAt, now }), ({ expiresAt, now }) => expiresAt <= now);

export const inviteStatusOf = (
  invite: {
    readonly createdById: string;
    readonly expiresAt: number | null;
    readonly inviteRoles: ReadonlyArray<{ readonly role: Role | undefined }>;
  },
  { now, creators }: { readonly now: Option.Option<number>; readonly creators: InviteCreators },
): InviteStatus => {
  if (hasExpired({ expiresAt: Option.fromNullishOr(invite.expiresAt), now })) {
    return InviteStatus.Expired();
  }

  const permissionsById = new globalThis.Map(
    Array.map(creators.roles, (role) => [role.id, permissionsOf(role)]),
  );
  const roleGrants = Array.map(assignedRolesOf(invite.inviteRoles), (role) => ({
    ...role,
    permissions: permissionsById.get(role.id) ?? [],
  }));

  return pipe(
    creators.accessOf(invite.createdById),
    Option.flatMap((creator) => inviteBlockOf(creator, roleGrants)),
    Option.match({
      onNone: () => InviteStatus.Open(),
      onSome: (block) => InviteStatus.Blocked({ block }),
    }),
  );
};
