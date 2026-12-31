import type { Query } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

export const radarsUppermostFirst = <TReturn>(
  radars: Query<"radar", SyncSchema, TReturn>,
): Query<"radar", SyncSchema, TReturn> => radars.orderBy("sortOrder", "asc");
