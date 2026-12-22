import { Array, Schema } from "effect";

import { Permission, RoleId } from "@cs-grenade/contracts/access";

export const StoredRole = Schema.Struct({
  id: RoleId,
  rank: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

export const GrantedRole = Schema.Struct({
  ...StoredRole.fields,
  rolePermissions: Schema.Array(Schema.Struct({ permission: Permission })),
});
export interface GrantedRole extends Schema.Schema.Type<typeof GrantedRole> {}

export const roleGrant = ({ id, rank, rolePermissions }: GrantedRole) => ({
  id,
  rank,
  permissions: Array.map(rolePermissions, ({ permission }) => permission),
});
