import { createRouter as createTanStackRouter } from "@tanstack/react-router";

import { recordBrowserException, startBrowserTelemetry } from "@/features/observability/browser";
import { pageTimeline } from "@/features/observability/page-timeline";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const router = createTanStackRouter({
    defaultOnCatch: (error) => recordBrowserException("react", error),
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });
  if (import.meta.env.PROD && typeof window !== "undefined") {
    startBrowserTelemetry(pageTimeline(router));
  }

  return router;
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
