import { Array, pipe, Record } from "effect";
import { expect, test } from "vite-plus/test";

import { metrics, zeroCache } from "@cs-grenade/server/telemetry-names";
import { browser } from "@cs-grenade/web/browser-telemetry-names";

import { dashboardOf } from "../src/dashboard.ts";

const { charts, layout } = dashboardOf("CS-Grenade test", {
  logs: "logs",
  metrics: "metrics",
  traces: "traces",
});

test("every dashboard chart has its own place", () => {
  expect(Array.map(layout, ({ i }) => i)).toEqual(Array.map(charts, ({ id }) => id));

  const places = pipe(
    layout,
    Array.map(({ x, y }) => `${x},${y}`),
    Array.dedupe,
  );
  expect(places).toHaveLength(charts.length);
});

test("every metric we export has a chart", () => {
  const exported = Array.flatMap([metrics, zeroCache.metrics, browser.metrics], (names) =>
    Record.values<string, string>(names),
  );
  const queries = JSON.stringify(charts);

  const uncharted = Array.filter(exported, (name) => !queries.includes(`\`metrics\`:\`${name}\``));
  expect(uncharted).toEqual([]);
});

test("charts cast the custom attributes they group by, because Axiom refuses untyped ones", () => {
  const untypedGrouping = / by [^"|]*(?<!tostring\()\['attributes\.custom'\]/;

  expect(JSON.stringify(charts)).not.toMatch(untypedGrouping);
});
