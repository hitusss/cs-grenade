import type { RoleGrant } from "../src/access/access.ts";

import { Option } from "effect";

import { everyoneRoleId } from "@cs-grenade/contracts/access";

import { resolveAccess } from "../src/access/access.ts";

export const everyone: RoleGrant = { id: everyoneRoleId, rank: 0, permissions: [] };
export const admin: RoleGrant = { id: "admin", rank: 3, permissions: ["administrator"] };

export const moderator: RoleGrant = {
  id: "moderator",
  rank: 2,
  permissions: ["member.update", "role.update"],
};

export const player: RoleGrant = { id: "player", rank: 1, permissions: [] };

export const member = (userId: string, ...memberRoles: ReadonlyArray<RoleGrant>) =>
  resolveAccess({ userId, ownerId: Option.some("owner"), roles: [everyone, ...memberRoles] });

export const owner = resolveAccess({
  userId: "owner",
  ownerId: Option.some("owner"),
  roles: [everyone],
});
