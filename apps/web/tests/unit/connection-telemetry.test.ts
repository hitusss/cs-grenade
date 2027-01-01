import type { BrowserEvent } from "@cs-grenade/contracts/observability";

import { expect, test } from "vite-plus/test";

import { connectionReporter } from "@/features/sync/connection-telemetry";

const reporterFor = ({ visible }: { readonly visible: boolean }) => {
  const events: BrowserEvent[] = [];
  const record = (event: BrowserEvent) => {
    events.push(event);
  };

  return { ...connectionReporter({ record, visible }), events };
};

test("connecting is timed from opening the page until sync is connected", () => {
  const { changeStatus, events } = reporterFor({ visible: true });
  changeStatus("initializing", 0);
  changeStatus("connecting", 400);
  changeStatus("connected", 1000);

  expect(events).toEqual([{ type: "sync", phase: "initial", durationMs: 1000 }]);
});

test("a tab that lost sync while hidden is timed from when the Member returns to it", () => {
  const { changeStatus, changeVisibility, events } = reporterFor({ visible: true });
  changeStatus("connected", 0);
  changeVisibility(false, 1000);
  changeStatus("disconnected", 300_000);
  changeVisibility(true, 3_600_000);
  changeStatus("connecting", 3_600_001);
  changeStatus("connected", 3_600_250);

  expect(events).toEqual([{ type: "sync", phase: "reconnect", durationMs: 250 }]);
});

test("looking at another tab during an outage doesn't hide the wait before it", () => {
  const { changeStatus, changeVisibility, events } = reporterFor({ visible: true });
  changeStatus("connected", 0);
  changeStatus("disconnected", 1000);
  changeVisibility(false, 5000);
  changeVisibility(true, 60_000);
  changeStatus("connected", 62_000);

  expect(events).toEqual([{ type: "sync", phase: "reconnect", durationMs: 6000 }]);
});

test("time spent signed out isn't counted as connecting", () => {
  const { changeStatus, events } = reporterFor({ visible: true });
  changeStatus("connecting", 0);
  changeStatus("needs-auth", 100);
  changeStatus("connecting", 90_000);
  changeStatus("connected", 90_500);

  expect(events).toEqual([{ type: "sync", phase: "initial", durationMs: 500 }]);
});
