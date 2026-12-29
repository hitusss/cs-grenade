import type { AnyRouter } from "@tanstack/react-router";

import { Array, Option, pipe, Schema } from "effect";

import { Page } from "@cs-grenade/contracts/observability";

const decodePage = Schema.decodeUnknownOption(Page);

const withoutTrailingSlash = (path: string) => (path === "/" ? path : path.replace(/\/$/, ""));

const pageOf = (router: AnyRouter, pathname: string): Page => {
  const [, , route] = router.getMatchedRoutes(pathname);

  return pipe(
    Option.fromNullishOr(route),
    Option.flatMap(({ fullPath }) => decodePage(withoutTrailingSlash(fullPath))),
    Option.getOrElse((): Page => "unmatched"),
  );
};

export interface PageTimeline {
  readonly current: () => Page;
  readonly at: (timeMs: number) => Page;
}

export function pageTimeline(router: AnyRouter): PageTimeline {
  const landing = pageOf(router, window.location.pathname);
  const visits: { readonly page: Page; readonly sinceMs: number }[] = [];
  router.subscribe("onResolved", ({ toLocation }) => {
    visits.push({ page: pageOf(router, toLocation.pathname), sinceMs: performance.now() });
  });

  return {
    current: () => pageOf(router, window.location.pathname),
    at: (timeMs) =>
      pipe(
        Array.findLast(visits, ({ sinceMs }) => sinceMs <= timeMs),
        Option.match({ onNone: () => landing, onSome: ({ page }) => page }),
      ),
  };
}
