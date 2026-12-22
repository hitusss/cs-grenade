import { Record } from "effect";

import { database, makeDependency, observeDependency } from "@cs-grenade/observability/dependency";

import {
  batchOperations,
  databaseOperations,
  metrics,
  storeOperations,
} from "./telemetry-names.ts";

const media = makeDependency({ metric: metrics.mediaDuration, slowThresholdMs: 1000 });
const sync = makeDependency({ metric: metrics.syncDuration, slowThresholdMs: 1000 });

export const observeOperation = {
  ...Record.map(databaseOperations, (operation) => observeDependency(database, { operation })),
  ...Record.map(storeOperations, (operation) => {
    const writesMedia = operation === storeOperations.put || operation === storeOperations.delete;

    return observeDependency(media, {
      operation,
      slowThresholdMs: writesMedia ? 5000 : media.slowThresholdMs,
    });
  }),
  ...Record.map(batchOperations, (operation) =>
    observeDependency(sync, {
      operation,
      slowThresholdMs: operation === batchOperations.mutate ? 2000 : sync.slowThresholdMs,
    }),
  ),
};
