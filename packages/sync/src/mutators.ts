import type { SyncSchema } from "./schema.ts";

import { defineMutatorsWithType } from "@rocicorp/zero";

import { grenadeLineupMutators } from "./grenade-lineups/mutators.ts";
import { inviteMutators } from "./invites/mutators.ts";
import { mapMutators } from "./maps/mutators.ts";
import { memberMutators } from "./members/mutators.ts";
import { ownershipMutators } from "./ownership/mutators.ts";
import { roleMutators } from "./roles/mutators.ts";
import { tacticMutators } from "./tactics/mutators.ts";

export const mutators = defineMutatorsWithType<SyncSchema>()({
  roles: roleMutators,
  members: memberMutators,
  invites: inviteMutators,
  maps: mapMutators,
  grenadeLineups: grenadeLineupMutators,
  tactics: tacticMutators,
  ownership: ownershipMutators,
});
