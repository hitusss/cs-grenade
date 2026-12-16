import type { BrowserEvent } from "@cs-grenade/contracts/observability";
import type { SyncStatus } from "./use-sync-status";

export function connectionReporter(record: (event: BrowserEvent) => void) {
  let previous: SyncStatus | undefined;
  let phase: "initial" | "reconnect" = "initial";
  let started: number | undefined;

  return (state: SyncStatus, now: number) => {
    if (previous === state) return;
    previous = state;
    record({ type: "connection", state });
    if (state === "closed") {
      started = undefined;
      return;
    }
    if (state !== "connected") {
      started ??= now;
      return;
    }
    if (started !== undefined) {
      const durationMs = now - started;
      if (durationMs <= 3_600_000) record({ type: "sync", phase, durationMs });
    }
    phase = "reconnect";
    started = undefined;
  };
}
