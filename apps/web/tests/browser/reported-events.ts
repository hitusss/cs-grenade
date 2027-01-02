import { startBrowserTelemetry } from "@/features/observability/browser";
import { report } from "./upload";

export const startReporting = () =>
  startBrowserTelemetry({ current: () => "/maps", at: () => "/maps" });

export const reportedEvents = (): unknown => {
  window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));

  return JSON.parse(globalThis.String(report.mock.lastCall?.[1]?.body));
};
