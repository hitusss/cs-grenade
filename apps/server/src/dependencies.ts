import type { Dependency } from "@cs-grenade/observability/dependency";

export const mediaStorage: Dependency = { name: "storage", slowThresholdMillis: 1000 };

export const zero: Dependency = { name: "sync", slowThresholdMillis: 1000 };
