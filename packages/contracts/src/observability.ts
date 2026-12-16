import { Schema } from "effect";

export const browserTelemetryPath = "/api/telemetry/browser";
export const maxBrowserEvents = 16;
const durationMs = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 3_600_000 }));
const event = Schema.Union([
  Schema.Struct({ type: Schema.tag("LCP"), value: durationMs }),
  Schema.Struct({ type: Schema.tag("INP"), value: durationMs }),
  Schema.Struct({
    type: Schema.tag("CLS"),
    value: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
  Schema.Struct({
    type: Schema.tag("exception"),
    kind: Schema.Literals(["error", "rejection", "react"]),
  }),
  Schema.Struct({
    type: Schema.tag("mutation"),
    error: Schema.Literals([
      "MutationSubmissionError",
      "MutationClientError",
      "MutationServerError",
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
    durationMs,
  }),
  Schema.Struct({
    type: Schema.tag("media"),
    initiator: Schema.Literals(["img", "fetch", "video"]),
    delivery: Schema.Literals(["cache", "network", "error", "unknown"]),
    durationMs,
  }),
  Schema.Struct({
    type: Schema.tag("conversion"),
    format: Schema.Literals(["mp4", "webp"]),
    outcome: Schema.Literals(["success", "failure", "interrupted"]),
    durationMs,
  }),
]).pipe(Schema.toTaggedUnion("type"));
export type BrowserEvent = typeof event.Type;
export const BrowserBatch = Schema.fromJsonString(
  Schema.Array(event).check(Schema.isBetweenLength(1, maxBrowserEvents)),
);
