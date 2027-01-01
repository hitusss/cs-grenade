import type { PageTimeline } from "./page-timeline";

import { Array, Deferred, Effect, Option, Schema } from "effect";
import { onCLS, onINP, onLCP, type Metric } from "web-vitals";

import {
  browserTelemetryPath,
  BrowserEvent,
  type ExceptionKind,
  ExceptionName,
} from "@cs-grenade/contracts/observability";

import { makeBrowserBatcher } from "./batching";
import { observeMedia } from "./media-timing";
import { scriptFramesOf } from "./script-frames";
import { visibilityTimeline } from "./visibility-timeline";

interface Recorder {
  readonly record: (event: BrowserEvent) => void;
  readonly pages: PageTimeline;
}

let recorder = Option.none<Recorder>();

class BrowserDeliveryFailed extends Schema.TaggedError<
  BrowserDeliveryFailed,
  { readonly brand: unique symbol }
>()("BrowserDeliveryFailed", { cause: Schema.optionalKey(Schema.Defect()) }) {}

const sendBrowserBatch = Effect.fn("BrowserTelemetry.send")(function* (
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
    return yield* new BrowserDeliveryFailed({});
  }
});

export function recordBrowserEvent(event: BrowserEvent) {
  if (Option.isSome(recorder)) {
    recorder.value.record(event);
  }
}

const leavingReports = new globalThis.Set<() => void>();

export function reportOnLeaving(report: () => void) {
  leavingReports.add(report);

  return () => {
    leavingReports.delete(report);
  };
}

const decodeExceptionName = Schema.decodeUnknownOption(ExceptionName);

const exceptionNameOf = (error: unknown): ExceptionName =>
  error instanceof Error
    ? Option.getOrElse(decodeExceptionName(error.name), () => "other")
    : "other";

export function recordBrowserException(kind: ExceptionKind, error: unknown) {
  if (Option.isSome(recorder)) {
    const { record, pages } = recorder.value;
    record(
      BrowserEvent.cases.exception.make({
        kind,
        name: exceptionNameOf(error),
        page: pages.current(),
        frames: scriptFramesOf(error, window.location),
      }),
    );
  }
}

const startOfLastEntry = ({ entries }: Metric) =>
  Option.match(Array.last(entries), { onNone: () => 0, onSome: ({ startTime }) => startTime });

const browserSession = Effect.fnUntraced(function* (pages: PageTimeline) {
  const batch = yield* makeBrowserBatcher((events) =>
    Effect.catchTag(sendBrowserBatch(events), "BrowserDeliveryFailed", () => Effect.void),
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
  recorder = Option.some({ record: batch.record, pages });
  observeMedia(batch.record, controller.signal);
  window.addEventListener("error", ({ error }) => recordBrowserException("error", error), options);
  window.addEventListener(
    "unhandledrejection",
    ({ reason }) => recordBrowserException("rejection", reason),
    options,
  );
  const recordVital = (vital: Option.Option<BrowserEvent>) => {
    if (Option.isSome(vital)) {
      batch.record(vital.value);
    }
  };
  const measured = (metric: Metric) => ({
    page: pages.at(startOfLastEntry(metric)),
    value: metric.value,
  });
  onLCP((metric) => recordVital(BrowserEvent.cases.LCP.makeOption(measured(metric))));
  const visibility = visibilityTimeline(controller.signal);
  onINP((metric) => {
    const wasHidden = Option.exists(Array.last(metric.entries), visibility.wasHiddenDuring);
    if (!wasHidden && !navigator.webdriver) {
      recordVital(BrowserEvent.cases.INP.makeOption(measured(metric)));
    }
  });
  onCLS((metric) => recordVital(BrowserEvent.cases.CLS.makeOption(measured(metric))));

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
      for (const report of leavingReports) {
        report();
      }

      // Chromium can fire pagehide before Web Vitals reports CLS on visibilitychange.
      leaving = !event.persisted;
      flush();
    },
    options,
  );
  yield* Deferred.await(exited);
  yield* batch.awaitDelivery;
}, Effect.scoped);

export function startBrowserTelemetry(pages: PageTimeline) {
  if (Option.isNone(recorder)) {
    Effect.runFork(browserSession(pages));
  }
}
