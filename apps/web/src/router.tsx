import { createRouter as createTanStackRouter } from "@tanstack/react-router";

import { recordBrowserEvent, startBrowserTelemetry } from "./features/observability/browser";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  if (import.meta.env.PROD && typeof window !== "undefined") startBrowserTelemetry();
  const router = createTanStackRouter({
    defaultOnCatch: () => recordBrowserEvent({ type: "exception", kind: "react" }),
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
