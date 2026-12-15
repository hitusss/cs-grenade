import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { onCLS, onINP, onLCP } from "web-vitals";

import {
  browserTelemetryPath,
  maxBrowserEvents,
  type BrowserEvent,
} from "@cs-grenade/contracts/observability";

const pending: BrowserEvent[] = [];
let started = false;
let cancelFlush: (() => void) | undefined;

class BrowserDeliveryFailed extends Schema.TaggedError<
  BrowserDeliveryFailed,
  { readonly brand: unique symbol }
>()("BrowserDeliveryFailed", { cause: Schema.Defect() }) {}

export const sendBrowserBatch = Effect.fn("BrowserTelemetry.send")(function* (
  events: ReadonlyArray<BrowserEvent>,
) {
  const response = yield* Effect.tryPromise({
    try: (signal) =>
      fetch(browserTelemetryPath, {
        signal,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(events),
        credentials: "omit",
        referrerPolicy: "origin",
        mode: "same-origin",
        redirect: "error",
        keepalive: true,
      }),
    catch: (cause) => new BrowserDeliveryFailed({ cause }),
  });
  if (!response.ok)
    return yield* new BrowserDeliveryFailed({ cause: new Error(`HTTP ${response.status}`) });
});

function flush() {
  cancelFlush?.();
  cancelFlush = undefined;
  if (!pending.length) return;
  Effect.runFork(sendBrowserBatch(pending.splice(0)).pipe(Effect.ignore));
}

const delayedFlush = Effect.sync(() => {
  cancelFlush = undefined;
  flush();
}).pipe(Effect.delay("10 seconds"));

export function recordBrowserEvent(event: BrowserEvent) {
  if (!started || pending.length >= maxBrowserEvents) return;
  pending.push(event);
  cancelFlush ??= Effect.runCallback(delayedFlush);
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
