import type { SyncStatus } from "./use-sync-status";

import { Option } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

const connectingStatuses: ReadonlySet<SyncStatus> = new globalThis.Set([
  "initializing",
  "connecting",
  "disconnected",
]);

export function connectionReporter({
  record,
  visible,
}: {
  readonly record: (event: BrowserEvent) => void;
  readonly visible: boolean;
}) {
  let isVisible = visible;
  let isWaiting = false;
  let hasConnected = false;
  let waitedMillis = 0;
  let countedUntil = 0;

  const countWait = (nowMillis: number) => {
    if (isWaiting && isVisible) {
      waitedMillis += nowMillis - countedUntil;
    }
    countedUntil = nowMillis;
  };

  const recordConnected = () => {
    const connected = BrowserEvent.cases.sync.makeOption({
      phase: hasConnected ? "reconnect" : "initial",
      durationMs: waitedMillis,
    });
    if (Option.isSome(connected)) {
      record(connected.value);
    }
  };

  return {
    changeStatus: (status: SyncStatus, nowMillis: number) => {
      countWait(nowMillis);
      if (status === "connected") {
        if (isWaiting) {
          recordConnected();
        }
        hasConnected = true;
      }

      isWaiting = connectingStatuses.has(status);
      if (!isWaiting) {
        waitedMillis = 0;
      }
    },
    changeVisibility: (visible: boolean, nowMillis: number) => {
      countWait(nowMillis);
      isVisible = visible;
    },
  };
}
