import { Schema } from "effect";

import { Permission, RoleId } from "@cs-grenade/contracts/access";

export const StoredRole = Schema.Struct({
  id: RoleId,
  rank: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

export const GrantedRole = Schema.Struct({
  ...StoredRole.fields,
  rolePermissions: Schema.Array(Schema.Struct({ permission: Permission })),
});
export type GrantedRole = typeof GrantedRole.Type;
