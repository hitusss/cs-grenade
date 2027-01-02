import type { Schema } from "./zero-schema.gen.ts";

export type TableName = Extract<keyof Schema["tables"], string>;

export {
  schema,
  zql,
  type GrenadeLineup,
  type GrenadeLineupImage,
  type LandingSpot,
  type Map,
  type Radar,
  type Role,
  type RolePermission,
  type Tactic,
  type Schema as SyncSchema,
} from "./zero-schema.gen.ts";
