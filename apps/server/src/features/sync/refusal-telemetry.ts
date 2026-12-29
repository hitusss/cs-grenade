import { Effect, Metric } from "effect";

import { fields, metrics } from "./telemetry-names.ts";

const refusedConnections = Metric.counter(metrics.refusedConnections, { incremental: true });

export const recordRefusal = Effect.fnUntraced(function* (
  reason: "signed_out" | "too_many_connections",
) {
  const attributes = { [fields.refusal]: reason };
  yield* Metric.update(Metric.withAttributes(refusedConnections, attributes), 1);
  yield* Effect.annotateCurrentSpan(attributes);
});
