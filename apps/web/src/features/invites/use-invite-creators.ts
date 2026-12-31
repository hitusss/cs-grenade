import type { InviteCreators } from "./invite-status";

import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";
import { can, queries, resolveAccess, roleGrantOf } from "@cs-grenade/sync";

import { useAccess, useOwnerId } from "@/features/access/access-provider";
import { AccessCheck, useAccessCheck } from "@/features/access/use-access-check";
import { isConfirmed } from "@/features/sync/is-confirmed";

export function useInviteCreators(): InviteCreators {
  const access = useAccess();
  const accessCheck = useAccessCheck();
  const ownerId = useOwnerId();
  const canReadRoles = can(access, "role.read");
  const canReadMembers = can(access, "member.read");
  const [listedRoles, roleDetails] = useQuery(canReadRoles && queries.roles.list());
  const [listedMembers, memberDetails] = useQuery(canReadMembers && queries.members.list());
  const roles = listedRoles ?? [];
  const members = listedMembers ?? [];

  const accessConfirmed = AccessCheck.$is("Confirmed")(accessCheck);
  const rolesConfirmed = canReadRoles && isConfirmed(roleDetails);
  const membersConfirmed = canReadMembers && isConfirmed(memberDetails);

  const accessOf = (creatorId: string) => {
    if (!accessConfirmed) {
      return Option.none();
    }

    if (creatorId === access.userId) {
      return rolesConfirmed || !canReadRoles ? Option.some(access) : Option.none();
    }

    if (!rolesConfirmed || !membersConfirmed) {
      return Option.none();
    }

    return Option.map(
      Array.findFirst(members, (member) => member.id === creatorId),
      (member) => {
        const heldIds = new globalThis.Set<string>([
          everyoneRoleId,
          ...Array.map(member.memberRoles, ({ roleId }) => roleId),
        ]);
        const heldRoles = Array.filter(roles, (role) => heldIds.has(role.id));

        return resolveAccess({
          userId: creatorId,
          ownerId,
          roles: Array.map(heldRoles, roleGrantOf),
        });
      },
    );
  };

  return { accessOf, roles };
}
