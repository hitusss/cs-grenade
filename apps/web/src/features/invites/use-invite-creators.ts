import type { QueryResultDetails } from "@rocicorp/zero";
import type { InviteCreators } from "./invite-status";

import { useQuery } from "@rocicorp/zero/react";
import { Array, Option } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";
import { can, permissionsOf, queries, resolveAccess } from "@cs-grenade/sync";

import { AccessCheck, useAccessCheck } from "@/features/access/access-check";
import { useAccess, useOwnerID } from "@/features/access/access-provider";

const isConfirmed = ({ type }: QueryResultDetails) => type === "complete" || type === "cached";

export function useInviteCreators(): InviteCreators {
  const access = useAccess();
  const accessCheck = useAccessCheck();
  const ownerID = useOwnerID();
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

    if (creatorId === access.userID) {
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
          userID: creatorId,
          ownerID,
          roles: Array.map(heldRoles, (role) => ({ ...role, permissions: permissionsOf(role) })),
        });
      },
    );
  };

  return { accessOf, roles };
}
