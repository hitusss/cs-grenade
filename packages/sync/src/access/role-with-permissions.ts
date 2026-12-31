import type { Role, RolePermission } from "../schema.ts";

export interface RoleWithPermissions extends Role {
  readonly rolePermissions: ReadonlyArray<RolePermission>;
}
