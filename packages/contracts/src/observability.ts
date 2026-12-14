import * as Schema from "effect/Schema";

export const browserTelemetryPath = "/api/telemetry/browser";
export const maxBrowserEvents = 16;
const durationMs = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 3_600_000 }));
const event = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["LCP", "INP"]), value: durationMs }),
  Schema.Struct({
    type: Schema.Literal("CLS"),
    value: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  }),
  Schema.Struct({
    type: Schema.Literal("exception"),
    kind: Schema.Literals(["error", "rejection", "react"]),
  }),
  Schema.Struct({
    type: Schema.Literal("connection"),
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
    type: Schema.Literal("conversion"),
    format: Schema.Literals(["mp4", "webp"]),
    outcome: Schema.Literals(["success", "failure", "interrupted"]),
    durationMs,
  }),
]);
export type BrowserEvent = typeof event.Type;
export const BrowserBatch = Schema.fromJsonString(
  Schema.Array(event).check(Schema.isBetweenLength(1, maxBrowserEvents)),
);
