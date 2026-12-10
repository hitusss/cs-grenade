import type { SyncSchema } from "./schema.ts";

import { defineQueriesWithType } from "@rocicorp/zero";

import { accessQueries } from "./access/queries.ts";
import { inviteQueries } from "./invites/queries.ts";
import { memberQueries } from "./members/queries.ts";
import { roleQueries } from "./roles/queries.ts";

export const queries = defineQueriesWithType<SyncSchema>()({
  access: accessQueries,
  roles: roleQueries,
  members: memberQueries,
  invites: inviteQueries,
});
