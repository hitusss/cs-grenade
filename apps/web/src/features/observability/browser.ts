import { onCLS, onINP, onLCP } from "web-vitals";

import {
  browserTelemetryPath,
  maxBrowserEvents,
  type BrowserEvent,
} from "@cs-grenade/contracts/observability";

const pending: BrowserEvent[] = [];
let started = false;
let timer: number | undefined;

function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!pending.length) return;
  const body = JSON.stringify(pending.splice(0));
  void fetch(browserTelemetryPath, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    credentials: "omit",
    referrerPolicy: "origin",
    mode: "same-origin",
    redirect: "error",
    keepalive: true,
  }).catch(() => {});
}

export function recordBrowserEvent(event: BrowserEvent) {
  if (!started || pending.length >= maxBrowserEvents) return;
  pending.push(event);
  timer ??= window.setTimeout(flush, 10_000);
}

export function startBrowserTelemetry() {
  if (started) return;
  started = true;
  window.addEventListener("error", () => recordBrowserEvent({ type: "exception", kind: "error" }));
  window.addEventListener("unhandledrejection", () =>
    recordBrowserEvent({ type: "exception", kind: "rejection" }),
  );
  onLCP(({ value }) => recordBrowserEvent({ type: "LCP", value }));
  onINP(({ value }) => recordBrowserEvent({ type: "INP", value }));
  onCLS(({ value }) => recordBrowserEvent({ type: "CLS", value }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") queueMicrotask(flush);
  });
  window.addEventListener("pagehide", flush);
}
