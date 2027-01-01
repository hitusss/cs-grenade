import type { Dependency } from "@cs-grenade/observability/dependency";

export const mediaStorage: Dependency = { name: "storage", slowThresholdMs: 1000 };

export const zero: Dependency = { name: "sync", slowThresholdMs: 1000 };
