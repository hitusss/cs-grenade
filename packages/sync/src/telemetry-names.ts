import { accessOperations } from "./access/telemetry-names.ts";
import { grenadeLineupsOperations } from "./grenade-lineups/telemetry-names.ts";
import { invitesOperations } from "./invites/telemetry-names.ts";
import { mapsOperations } from "./maps/telemetry-names.ts";
import { mediaOperations } from "./media/telemetry-names.ts";
import { membersOperations } from "./members/telemetry-names.ts";
import { ownershipOperations } from "./ownership/telemetry-names.ts";
import { rolesOperations } from "./roles/telemetry-names.ts";
import { tacticsOperations } from "./tactics/telemetry-names.ts";

const sharedOperations = [
  "Sync.applyMutation",
  "Sync.existingId",
  "Sync.lockRow",
  "Sync.lockVersion",
  "Sync.lookupMutation",
  "Sync.rejectExistingId",
  "Sync.rejectStaleVersion",
  "Sync.runMutationWithFreshAccess",
] as const;

export const syncOperations = [
  ...tacticsOperations,
  ...accessOperations,
  ...grenadeLineupsOperations,
  ...invitesOperations,
  ...mapsOperations,
  ...mediaOperations,
  ...membersOperations,
  ...ownershipOperations,
  ...rolesOperations,
  ...sharedOperations,
] as const;

export type SyncOperation = (typeof syncOperations)[number];

export const syncOperation = <Name extends SyncOperation>(name: Name): Name => name;
