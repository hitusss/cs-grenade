import { Deferred, Effect, Option, Schema } from "effect";
import { onCLS, onINP, onLCP } from "web-vitals";

import { browserTelemetryPath, BrowserEvent } from "@cs-grenade/contracts/observability";

import { observeMedia } from "@/features/media/load-telemetry";
import { makeBrowserBatcher } from "./batching";

let recorder = Option.none<(event: BrowserEvent) => void>();

class BrowserDeliveryFailed extends Schema.TaggedError<
  BrowserDeliveryFailed,
  { readonly brand: unique symbol }
>()("BrowserDeliveryFailed", { cause: Schema.Defect() }) {}

class BrowserDeliveryRejected extends Schema.TaggedError<
  BrowserDeliveryRejected,
  { readonly brand: unique symbol }
>()("BrowserDeliveryRejected", { status: Schema.Int }) {}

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
  if (!response.ok) {
    return yield* new BrowserDeliveryRejected({ status: response.status });
  }
});

export function recordBrowserEvent(event: BrowserEvent) {
  if (Option.isSome(recorder)) {
    recorder.value(event);
  }
}

const browserSession = Effect.gen(function* () {
  const batch = yield* makeBrowserBatcher((events) =>
    Effect.catchTag(
      sendBrowserBatch(events),
      ["BrowserDeliveryFailed", "BrowserDeliveryRejected"],
      () => Effect.void,
    ),
  );
  const controller = yield* Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (controller) =>
      Effect.sync(() => {
        controller.abort();
        recorder = Option.none();
      }),
  );
  const options = { signal: controller.signal };
  recorder = Option.some(batch.record);
  observeMedia(batch.record, controller.signal);
  window.addEventListener(
    "error",
    () => batch.record(BrowserEvent.cases.exception.make({ kind: "error" })),
    options,
  );
  window.addEventListener(
    "unhandledrejection",
    () => batch.record(BrowserEvent.cases.exception.make({ kind: "rejection" })),
    options,
  );
  const recordVital = (vital: Option.Option<BrowserEvent>) => {
    if (Option.isSome(vital)) {
      batch.record(vital.value);
    }
  };
  onLCP(({ value }) => recordVital(BrowserEvent.cases.LCP.makeOption({ value })));
  onINP(({ value }) => recordVital(BrowserEvent.cases.INP.makeOption({ value })));
  onCLS(({ value }) => recordVital(BrowserEvent.cases.CLS.makeOption({ value })));

  const exited = yield* Deferred.make<void>();
  let leaving = false;
  const flush = () => {
    batch.flush();
    if (leaving && document.visibilityState === "hidden") {
      Deferred.doneUnsafe(exited, Effect.void);
    }
  };
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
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
  if (Option.isNone(recorder)) {
    Effect.runFork(browserSession);
  }
}
