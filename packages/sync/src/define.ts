import type { SyncContext } from "./context.ts";
import type { SyncSchema } from "./schema.ts";

import { defineMutatorWithType, defineQueryWithType } from "@rocicorp/zero";

export const defineQuery = defineQueryWithType<SyncSchema, SyncContext>();

export const defineMutator = defineMutatorWithType<SyncSchema, SyncContext>();
