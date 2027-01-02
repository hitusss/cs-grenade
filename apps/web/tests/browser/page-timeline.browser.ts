import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Array, pipe, Record } from "effect";
import { expect, test, vi } from "vite-plus/test";

import { Page } from "@cs-grenade/contracts/observability";

import { pageTimeline } from "@/features/observability/page-timeline";
import { routeTree } from "@/routeTree.gen";

test("every page of the app can be named in telemetry", () => {
  const router = createRouter({ routeTree, history: createMemoryHistory() });
  const pages = pipe(
    Record.keys(router.routesByPath),
    Array.map((path) => (path === "/" ? path : path.replace(/\/$/, ""))),
    Array.dedupe,
  );

  expect(new globalThis.Set([...pages, "unmatched"])).toEqual(new globalThis.Set(Page.literals));
});

test("a measurement belongs to the page shown when it happened, without its IDs", () => {
  const router = createRouter({ routeTree, history: createMemoryHistory() });
  const subscribe = vi.spyOn(router, "subscribe");
  const now = vi.spyOn(performance, "now");
  const timeline = pageTimeline(router);
  const visit = (pathname: string, timeMillis: number) => {
    now.mockReturnValueOnce(timeMillis);
    const toLocation = { ...router.state.location, pathname };
    subscribe.mock.calls[0]?.[1]({
      type: "onResolved",
      toLocation,
      pathChanged: true,
      hrefChanged: true,
      hashChanged: false,
    });
  };

  visit("/maps/private-canary", 100);
  visit("/tactics", 200);
  visit("/private-canary", 300);
  now.mockRestore();

  expect(timeline.at(150)).toBe("/maps/$mapId");
  expect(timeline.at(200)).toBe("/tactics");
  expect(timeline.at(350)).toBe("unmatched");
});
