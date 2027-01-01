import type { OperationName } from "@cs-grenade/observability/operation-name";

import { Record } from "effect";

import { database, makeDependency, observeDependency } from "@cs-grenade/observability/dependency";

import * as access from "./features/access/telemetry-names.ts";
import * as auth from "./features/auth/telemetry-names.ts";
import * as invites from "./features/invites/telemetry-names.ts";
import * as media from "./features/media/telemetry-names.ts";
import * as ownership from "./features/ownership/telemetry-names.ts";
import * as sync from "./features/sync/telemetry-names.ts";

const mediaStorage = makeDependency({ metric: media.metrics.mediaDuration, slowThresholdMs: 1000 });
const zero = makeDependency({ metric: sync.metrics.syncDuration, slowThresholdMs: 1000 });

const observeDatabase = <Key extends string>(
  operations: Record.ReadonlyRecord<Key, OperationName>,
) => Record.map(operations, (operation) => observeDependency(database, { operation }));

export const observeOperation = {
  access: observeDatabase(access.databaseOperations),
  auth: observeDatabase(auth.databaseOperations),
  invites: observeDatabase(invites.databaseOperations),
  media: {
    ...observeDatabase(media.databaseOperations),
    ...Record.map(media.storeOperations, (operation) => {
      const writesMedia =
        operation === media.storeOperations.put || operation === media.storeOperations.delete;

      return observeDependency(mediaStorage, {
        operation,
        slowThresholdMs: writesMedia ? 5000 : mediaStorage.slowThresholdMs,
      });
    }),
  },
  ownership: observeDatabase(ownership.databaseOperations),
  sync: Record.map(sync.batchOperations, (operation) =>
    observeDependency(zero, {
      operation,
      slowThresholdMs: operation === sync.batchOperations.mutate ? 2000 : zero.slowThresholdMs,
    }),
  ),
};
