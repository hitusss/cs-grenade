import type { InviteLifetime } from "@cs-grenade/contracts/invites";

import { Array, Option, pipe } from "effect";

export interface InviteFields {
  readonly lifetime: InviteLifetime;
  readonly roleIds: ReadonlyArray<string>;
}

export const emptyInviteFields: InviteFields = { lifetime: "7d", roleIds: [] };

export const nextRoleIdsOf = (
  roleIds: ReadonlyArray<string>,
  { roleId, checked }: { readonly roleId: string; readonly checked: boolean },
) => (checked ? [...roleIds, roleId] : Array.filter(roleIds, (id) => id !== roleId));

interface NamedRole {
  readonly id: string;
  readonly name: string;
}

export const unavailableRolesOf = (
  roleIds: ReadonlyArray<string>,
  {
    roles,
    grantable,
  }: { readonly roles: ReadonlyArray<NamedRole>; readonly grantable: ReadonlyArray<NamedRole> },
): ReadonlyArray<NamedRole> =>
  pipe(
    roleIds,
    Array.filter((roleId) => !Array.some(grantable, ({ id }) => id === roleId)),
    Array.map((roleId) => ({
      id: roleId,
      name: pipe(
        roles,
        Array.findFirst(({ id }) => id === roleId),
        Option.match({ onNone: () => "Deleted Role", onSome: ({ name }) => name }),
      ),
    })),
  );
