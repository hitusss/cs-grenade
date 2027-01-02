import type { OperationName } from "@cs-grenade/observability/operation-name";

import { Record } from "effect";

import { database, observeDependency } from "@cs-grenade/observability/dependency";

import * as access from "@/features/access/telemetry-names";
import * as auth from "@/features/auth/telemetry-names";
import * as media from "@/features/media/telemetry-names";
import * as sync from "@/features/sync/telemetry-names";
import { mediaStorage, zero } from "./dependencies.ts";

const observeDatabase = <Key extends string>(
  operations: Record.ReadonlyRecord<Key, OperationName>,
) => Record.map(operations, (operation) => observeDependency(database, { operation }));

export const observeOperation = {
  access: observeDatabase(access.databaseOperations),
  auth: observeDatabase(auth.databaseOperations),
  media: {
    ...observeDatabase(media.databaseOperations),
    ...Record.map(media.storeOperations, (operation) => {
      const writesMedia =
        operation === media.storeOperations.put || operation === media.storeOperations.delete;

      return observeDependency(mediaStorage, {
        operation,
        slowThresholdMillis: writesMedia ? 5000 : mediaStorage.slowThresholdMillis,
      });
    }),
  },
  sync: Record.map(sync.batchOperations, (operation) =>
    observeDependency(zero, {
      operation,
      slowThresholdMillis:
        operation === sync.batchOperations.mutate ? 2000 : zero.slowThresholdMillis,
    }),
  ),
};
