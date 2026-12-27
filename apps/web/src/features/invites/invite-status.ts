import { Array, Data, Option, pipe } from "effect";

import {
  InviteBlock,
  inviteBlock,
  permissionsOf,
  type Access,
  type Role,
  type RolePermission,
} from "@cs-grenade/sync";

import { assignedRoles } from "@/features/roles/assigned-roles";

export type InviteStatus = Data.TaggedEnum<{
  Open: {};
  Expired: {};
  Blocked: { readonly block: InviteBlock };
}>;
export const InviteStatus = Data.taggedEnum<InviteStatus>();

type RoleWithPermissions = Role & {
  readonly rolePermissions: ReadonlyArray<RolePermission>;
};

export interface InviteCreators {
  readonly accessOf: (creatorId: string) => Option.Option<Access>;
  readonly roles: ReadonlyArray<RoleWithPermissions>;
}

export const inviteStatusOf = (
  invite: {
    readonly createdById: string;
    readonly expiresAt: number | null;
    readonly inviteRoles: ReadonlyArray<{ readonly role: Role | undefined }>;
  },
  { now, creators }: { readonly now: Option.Option<number>; readonly creators: InviteCreators },
): InviteStatus => {
  const { expiresAt } = invite;
  if (expiresAt !== null && Option.exists(now, (time) => expiresAt <= time)) {
    return InviteStatus.Expired();
  }

  const permissionsById = new globalThis.Map(
    Array.map(creators.roles, (role) => [role.id, permissionsOf(role)]),
  );
  const roleGrants = Array.map(assignedRoles(invite.inviteRoles), (role) => ({
    ...role,
    permissions: permissionsById.get(role.id) ?? [],
  }));

  return pipe(
    creators.accessOf(invite.createdById),
    Option.flatMap((creator) => inviteBlock(creator, roleGrants)),
    Option.match({
      onNone: () => InviteStatus.Open(),
      onSome: (block) => InviteStatus.Blocked({ block }),
    }),
  );
};

export const blockedMessageOf = (block: InviteBlock, creator: string) =>
  InviteBlock.match(block, {
    CannotCreateInvites: () =>
      `This link does not work because ${creator} cannot create Invites now. Review the Roles of ${creator} to make it work again.`,
    CannotGiveRoles: () =>
      `This link does not work because ${creator} cannot give its Roles now. Review the Roles of ${creator} to make it work again.`,
  });
