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

  expect(events).toEqual([{ type: "sync", phase: "initial", durationMillis: 1000 }]);
});

test("a tab that lost sync while hidden is timed from when the Member returns to it", () => {
  const { changeStatus, changeVisibility, events } = reporterFor({ visible: true });
  changeStatus("connected", 0);
  changeVisibility(false, 1000);
  changeStatus("disconnected", 300_000);
  changeVisibility(true, 3_600_000);
  changeStatus("connecting", 3_600_001);
  changeStatus("connected", 3_600_250);

  expect(events).toEqual([{ type: "sync", phase: "reconnect", durationMillis: 250 }]);
});

test("looking at another tab during an outage doesn't hide the wait before it", () => {
  const { changeStatus, changeVisibility, events } = reporterFor({ visible: true });
  changeStatus("connected", 0);
  changeStatus("disconnected", 1000);
  changeVisibility(false, 5000);
  changeVisibility(true, 60_000);
  changeStatus("connected", 62_000);

  expect(events).toEqual([{ type: "sync", phase: "reconnect", durationMillis: 6000 }]);
});

test("time spent signed out isn't counted as connecting", () => {
  const { changeStatus, events } = reporterFor({ visible: true });
  changeStatus("connecting", 0);
  changeStatus("needs-auth", 100);
  changeStatus("connecting", 90_000);
  changeStatus("connected", 90_500);

  expect(events).toEqual([{ type: "sync", phase: "initial", durationMillis: 500 }]);
});

test("a Member who leaves before sync connects is still counted as having waited", () => {
  const { changeStatus, leavePage, events } = reporterFor({ visible: true });
  changeStatus("connecting", 0);
  leavePage(7000);

  expect(events).toEqual([{ type: "syncAbandoned", phase: "initial", durationMillis: 7000 }]);
});

test("leaving isn't counted as a wait when sync is connected or the tab was never visible", () => {
  const connected = reporterFor({ visible: true });
  connected.changeStatus("connecting", 0);
  connected.changeStatus("connected", 100);
  connected.leavePage(5000);
  expect(connected.events).toEqual([{ type: "sync", phase: "initial", durationMillis: 100 }]);

  const hidden = reporterFor({ visible: false });
  hidden.changeStatus("connecting", 0);
  hidden.leavePage(5000);
  expect(hidden.events).toEqual([]);
});

test("leaving within a second of losing sync isn't counted as a wait", () => {
  const { changeStatus, leavePage, events } = reporterFor({ visible: true });
  changeStatus("connecting", 0);
  changeStatus("connected", 800);
  changeStatus("connecting", 20_000);
  leavePage(20_219);

  expect(events).toEqual([{ type: "sync", phase: "initial", durationMillis: 800 }]);
});

test("a wait that goes on after returning to the page isn't counted twice", () => {
  const { changeStatus, leavePage, events } = reporterFor({ visible: true });
  changeStatus("connecting", 0);
  leavePage(3000);
  changeStatus("connected", 4000);

  expect(events).toEqual([
    { type: "syncAbandoned", phase: "initial", durationMillis: 3000 },
    { type: "sync", phase: "initial", durationMillis: 1000 },
  ]);
});
