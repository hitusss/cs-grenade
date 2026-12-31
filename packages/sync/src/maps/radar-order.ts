import type { Query } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

export const uppermostRadarSortOrder = 0;

export const radarSortOrderOf = (floorsAbove: number): number =>
  uppermostRadarSortOrder + floorsAbove;

export const radarsUppermostFirst = <TReturn>(
  radars: Query<"radar", SyncSchema, TReturn>,
): Query<"radar", SyncSchema, TReturn> => radars.orderBy("sortOrder", "asc");
