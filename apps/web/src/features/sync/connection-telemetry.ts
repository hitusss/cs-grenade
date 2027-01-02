import type { SyncPhase } from "@cs-grenade/contracts/observability";
import type { SyncStatus } from "./use-sync-status";

import { Option } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

const connectingStatuses: ReadonlySet<SyncStatus> = new globalThis.Set([
  "initializing",
  "connecting",
  "disconnected",
]);

const shortestAbandonedWaitMillis = 1000;

export const connectionReporter = ({
  record,
  visible,
}: {
  readonly record: (event: BrowserEvent) => void;
  readonly visible: boolean;
}) => {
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

  const currentWait = (): { readonly phase: SyncPhase; readonly durationMillis: number } => ({
    phase: hasConnected ? "reconnect" : "initial",
    durationMillis: waitedMillis,
  });

  const recordWait = (wait: Option.Option<BrowserEvent>) => {
    if (Option.isSome(wait)) {
      record(wait.value);
    }
  };

  return {
    changeStatus: (status: SyncStatus, nowMillis: number) => {
      countWait(nowMillis);
      if (status === "connected") {
        if (isWaiting) {
          recordWait(BrowserEvent.cases.sync.makeOption(currentWait()));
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
    leavePage: (nowMillis: number) => {
      countWait(nowMillis);
      if (isWaiting && waitedMillis >= shortestAbandonedWaitMillis) {
        recordWait(BrowserEvent.cases.syncAbandoned.makeOption(currentWait()));
        waitedMillis = 0;
      }
    },
  };
};
