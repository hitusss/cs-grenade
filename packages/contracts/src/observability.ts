import { Schema } from "effect";

export const browserTelemetryPath = "/api/telemetry/browser";
export const maxBrowserEvents = 16;

const durationMilliseconds = Schema.Finite.check(
  Schema.isBetween({ minimum: 0, maximum: 3_600_000 }),
);

const webVitals = [
  Schema.Struct({ type: Schema.tag("LCP"), value: durationMilliseconds }),
  Schema.Struct({ type: Schema.tag("INP"), value: durationMilliseconds }),
  Schema.Struct({
    type: Schema.tag("CLS"),
    value: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
] as const;

const exception = Schema.Struct({
  type: Schema.tag("exception"),
  kind: Schema.Literals(["error", "rejection", "react"]),
});

const syncEvents = [
  Schema.Struct({
    type: Schema.tag("mutation"),
    error: Schema.Literals([
      "MutationSubmissionError",
      "MutationDefect",
      "MutationClientError",
      "MutationServerError",
      "MutationSyncError",
      "MutationTransportError",
    ]),
  }),
  Schema.Struct({
    type: Schema.tag("connection"),
    state: Schema.Literals([
      "initializing",
      "connecting",
      "connected",
      "disconnected",
      "needs-auth",
      "error",
      "closed",
    ]),
  }),
  Schema.Struct({
    type: Schema.tag("sync"),
    phase: Schema.Literals(["initial", "reconnect"]),
    durationMs: durationMilliseconds,
  }),
] as const;

const mediaEvents = [
  Schema.Struct({
    type: Schema.tag("media"),
    initiator: Schema.Literals(["img", "fetch", "video"]),
    delivery: Schema.Literals(["cache", "network", "error", "unknown"]),
    durationMs: durationMilliseconds,
  }),
  Schema.Struct({
    type: Schema.tag("conversion"),
    format: Schema.Literals(["mp4", "webp"]),
    outcome: Schema.Literals(["success", "failure", "interrupted"]),
    durationMs: durationMilliseconds,
  }),
] as const;

export const BrowserEvent = Schema.Union([
  ...webVitals,
  exception,
  ...syncEvents,
  ...mediaEvents,
]).pipe(Schema.toTaggedUnion("type"));
export type BrowserEvent = typeof BrowserEvent.Type;

export const BrowserBatch = Schema.fromJsonString(
  Schema.Array(BrowserEvent).check(Schema.isBetweenLength(1, maxBrowserEvents)),
);
