import type { SyncContext } from "./context.ts";
import type { SyncSchema } from "./schema.ts";

import { defineQueriesWithType, defineQueryWithType } from "@rocicorp/zero";

export const defineQuery = defineQueryWithType<SyncSchema, SyncContext>();

export const queries = defineQueriesWithType<SyncSchema>()({});
