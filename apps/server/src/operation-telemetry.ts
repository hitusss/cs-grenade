import {
  database,
  makeDependency,
  observeDependency,
  type Dependency,
} from "@cs-grenade/observability/dependency";

import { metrics, operations } from "./telemetry-names.ts";

const media = makeDependency(metrics.mediaDuration, 1000);
const sync = makeDependency(metrics.syncDuration, 1000);

interface Observed {
  readonly dependency: Dependency;
  readonly slowMs?: number;
}

const observed = {
  [operations.access]: { dependency: database },
  [operations.invite]: { dependency: database },
  [operations.setup]: { dependency: database },
  [operations.session]: { dependency: database },
  [operations.record]: { dependency: database },
  [operations.find]: { dependency: database },
  [operations.pendingDeletions]: { dependency: database },
  [operations.forgetUnused]: { dependency: database },
  [operations.acknowledgeDeletion]: { dependency: database },
  [operations.put]: { dependency: media, slowMs: 5000 },
  [operations.get]: { dependency: media },
  [operations.head]: { dependency: media },
  [operations.delete]: { dependency: media, slowMs: 5000 },
  [operations.query]: { dependency: sync },
  [operations.mutate]: { dependency: sync, slowMs: 2000 },
} satisfies Record<string, Observed>;

export const observeOperation = (operation: keyof typeof observed) => {
  const { dependency, slowMs }: Observed = observed[operation];
  return observeDependency(dependency, operation, slowMs);
};
