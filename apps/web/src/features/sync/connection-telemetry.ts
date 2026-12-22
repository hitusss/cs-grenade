import type { SyncStatus } from "./use-sync-status";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

export function connectionReporter(record: (event: BrowserEvent) => void) {
  let previous: SyncStatus | undefined;
  let hasConnected = false;
  let started: number | undefined;

  return (state: SyncStatus, nowMillis: number) => {
    if (previous === state) {
      return;
    }

    previous = state;
    record(BrowserEvent.cases.connection.make({ state }));

    if (state === "closed") {
      started = undefined;
      return;
    }

    if (state !== "connected") {
      started ??= nowMillis;
      return;
    }

    if (started !== undefined) {
      const durationMs = nowMillis - started;
      if (durationMs >= 0 && durationMs <= 3_600_000) {
        const phase = hasConnected ? "reconnect" : "initial";
        record(BrowserEvent.cases.sync.make({ phase, durationMs }));
      }
    }

    hasConnected = true;
    started = undefined;
  };
}
