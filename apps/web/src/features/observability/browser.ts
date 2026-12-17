import { Deferred, Effect, Schema } from "effect";
import { onCLS, onINP, onLCP } from "web-vitals";

import { browserTelemetryPath, type BrowserEvent } from "@cs-grenade/contracts/observability";

import { makeBrowserBatcher } from "./batching";
import { observeMedia } from "./media";

let record: ((event: BrowserEvent) => void) | undefined;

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

export function recordBrowserEvent(event: BrowserEvent) {
  record?.(event);
}

const browserSession = Effect.gen(function* () {
  const batch = yield* makeBrowserBatcher(sendBrowserBatch);
  const controller = yield* Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (controller) =>
      Effect.sync(() => {
        controller.abort();
        record = undefined;
      }),
  );
  const options = { signal: controller.signal };
  record = batch.record;
  observeMedia(batch.record, controller.signal);
  window.addEventListener(
    "error",
    () => batch.record({ type: "exception", kind: "error" }),
    options,
  );
  window.addEventListener(
    "unhandledrejection",
    () => batch.record({ type: "exception", kind: "rejection" }),
    options,
  );
  onLCP(({ value }) => batch.record({ type: "LCP", value }));
  onINP(({ value }) => batch.record({ type: "INP", value }));
  onCLS(({ value }) => batch.record({ type: "CLS", value }));
  const exited = yield* Deferred.make<void>();
  let leaving = false;
  const flush = () => {
    batch.flush();
    if (leaving && document.visibilityState === "hidden") Deferred.doneUnsafe(exited, Effect.void);
  };
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") flush();
    },
    options,
  );
  window.addEventListener(
    "pagehide",
    (event) => {
      // Chromium can fire pagehide before Web Vitals reports CLS on visibilitychange.
      leaving = !event.persisted;
      flush();
    },
    options,
  );
  yield* Deferred.await(exited);
  yield* batch.awaitDelivery;
}).pipe(Effect.scoped);

export function startBrowserTelemetry() {
  if (!record) Effect.runFork(browserSession);
}
