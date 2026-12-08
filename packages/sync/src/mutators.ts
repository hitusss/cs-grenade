import type { SyncContext } from "./context.ts";
import type { SyncSchema } from "./schema.ts";

import { defineMutatorsWithType, defineMutatorWithType } from "@rocicorp/zero";

export const defineMutator = defineMutatorWithType<SyncSchema, SyncContext>();

export const mutators = defineMutatorsWithType<SyncSchema>()({});
