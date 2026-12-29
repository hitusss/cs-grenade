import { database } from "@cs-grenade/observability/dependency";

import * as access from "./features/access/telemetry-names.ts";
import * as auth from "./features/auth/telemetry-names.ts";
import * as invites from "./features/invites/telemetry-names.ts";
import * as media from "./features/media/telemetry-names.ts";
import * as ownership from "./features/ownership/telemetry-names.ts";
import * as sync from "./features/sync/telemetry-names.ts";

export { zeroCache } from "./features/sync/telemetry-names.ts";

export const databaseOperations = {
  ...auth.databaseOperations,
  ...access.databaseOperations,
  ...ownership.databaseOperations,
  ...invites.databaseOperations,
  ...media.databaseOperations,
} as const;

export const storeOperations = media.storeOperations;

export const batchOperations = sync.batchOperations;

export const operations = {
  ...auth.operations,
  ...access.operations,
  ...ownership.operations,
  ...invites.operations,
  ...media.operations,
  ...sync.operations,
} as const;

export const messages = { ...auth.messages, ...media.messages, ...sync.messages } as const;

export const metrics = {
  databaseDuration: database.metric,
  ...auth.metrics,
  ...media.metrics,
  ...sync.metrics,
} as const;

export const fields = { ...auth.fields, ...media.fields, ...sync.fields } as const;

export const failureMessages = {
  ConfigError:
    "Server request failed because the configuration could not be loaded. Check the Worker bindings.",
  ...access.failureMessages,
  ...auth.failureMessages,
  ...invites.failureMessages,
  ...media.failureMessages,
  ...ownership.failureMessages,
  ...sync.failureMessages,
} as const;
