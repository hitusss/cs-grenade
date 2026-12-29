import { Array, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { dashboardOf } from "../src/dashboard.ts";

const { charts, layout } = dashboardOf("CS-Grenade test", { logs: "logs", metrics: "metrics" });

test("every dashboard chart has its own place", () => {
  expect(Array.map(layout, ({ i }) => i)).toEqual(Array.map(charts, ({ id }) => id));

  const places = pipe(
    layout,
    Array.map(({ x, y }) => `${x},${y}`),
    Array.dedupe,
  );
  expect(places).toHaveLength(charts.length);
});
