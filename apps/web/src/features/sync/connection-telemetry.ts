import type { SyncStatus } from "./use-sync-status";

import { Option } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

export function connectionReporter(record: (event: BrowserEvent) => void) {
  let previous = Option.none<SyncStatus>();
  let hasConnected = false;
  let startedAt = Option.none<number>();

  return (state: SyncStatus, nowMillis: number) => {
    if (Option.contains(previous, state)) {
      return;
    }

    previous = Option.some(state);
    record(BrowserEvent.cases.connection.make({ state }));

    if (state === "closed") {
      startedAt = Option.none();
      return;
    }

    if (state !== "connected") {
      startedAt = Option.orElseSome(startedAt, () => nowMillis);
      return;
    }

    const connected = Option.flatMap(startedAt, (startedMillis) =>
      BrowserEvent.cases.sync.makeOption({
        phase: hasConnected ? "reconnect" : "initial",
        durationMs: nowMillis - startedMillis,
      }),
    );
    if (Option.isSome(connected)) {
      record(connected.value);
    }

    hasConnected = true;
    startedAt = Option.none();
  };
}
