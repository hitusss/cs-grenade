import type { Schema } from "./zero-schema.gen.ts";

export type TableName = Extract<keyof Schema["tables"], string>;

export {
  schema,
  zql,
  type GrenadeLineup,
  type GrenadeLineupImage,
  type Instance,
  type Invite,
  type InviteRole,
  type LandingSpot,
  type Map,
  type MemberRole,
  type Radar,
  type Role,
  type RolePermission,
  type Tactic,
  type Schema as SyncSchema,
  type User,
} from "./zero-schema.gen.ts";
