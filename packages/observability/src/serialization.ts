import type { WorkerTelemetry } from "./policy.ts";

import { Array, Effect, Layer, Option } from "effect";
import { HttpBody } from "effect/http";
import { OtlpSerialization } from "effect/observability";

import { isOperationName } from "./operation-name.ts";
import { requestFields } from "./policy.ts";

// Effect's default OTLP records include exception messages, stacks and log arguments:
// effect/src/observability/OtlpTracer.ts and OtlpLogger.ts
export const safeSerialization = ({
  fields,
  requestSpan,
  metrics,
  expectedErrors,
  knownErrors,
  safeMessage,
}: WorkerTelemetry) =>
  Layer.effect(
    OtlpSerialization.OtlpSerialization,
    Effect.gen(function* () {
      const encode = yield* OtlpSerialization.OtlpSerialization;

      return OtlpSerialization.OtlpSerialization.of({
        traces: (data) => {
          for (const resource of data.resourceSpans) {
            for (const scope of resource.scopeSpans) {
              for (const [index, span] of scope.spans.entries()) {
                const status = Array.findFirst(
                  span.attributes,
                  ({ key }) => key === requestFields.status,
                );
                const exceptionType = Option.gen(function* () {
                  const event = yield* Array.findFirst(
                    span.events,
                    ({ name }) => name === "exception",
                  );
                  const type = yield* Array.findFirst(
                    event.attributes,
                    ({ key }) => key === "exception.type",
                  );

                  return yield* Option.fromNullishOr(type.value.stringValue);
                });

                const serverError = Option.exists(
                  status,
                  ({ value }) => globalThis.Number(value.intValue) >= 500,
                );
                const expectedFailure = Option.exists(exceptionType, (type) =>
                  expectedErrors.has(type),
                );
                const failed = serverError || (span.status.code === 2 && !expectedFailure);

                const attributes = Array.filter(span.attributes, ({ key }) => fields.has(key));
                const errorType = Option.filter(
                  exceptionType,
                  (type) =>
                    knownErrors.has(type) &&
                    !Array.some(attributes, ({ key }) => key === requestFields.errorType),
                );

                scope.spans[index] = {
                  ...span,
                  name:
                    span.name === requestSpan || isOperationName(span.name)
                      ? span.name
                      : "internal",
                  attributes: [
                    ...attributes,
                    ...Array.map(Option.toArray(errorType), (type) => ({
                      key: requestFields.errorType,
                      value: { stringValue: type },
                    })),
                  ],
                  events: [],
                  links: [],
                  status: { code: failed ? 2 : 0 },
                };
              }
            }
          }

          return encode.traces(data);
        },
        logs: (data) => {
          for (const resource of data.resourceLogs) {
            for (const scope of resource.scopeLogs) {
              for (const record of scope.logRecords ?? []) {
                record.attributes = Array.filter(record.attributes, ({ key }) => fields.has(key));
                record.body = { stringValue: safeMessage(record.body?.stringValue) };
              }
            }
          }

          return encode.logs(data);
        },
        metrics: (data) => {
          let measured = false;

          for (const resource of data.resourceMetrics) {
            for (const scope of resource.scopeMetrics) {
              scope.metrics = Array.filter(scope.metrics, ({ name }) => metrics.has(name));
              measured ||= Array.isArrayNonEmpty(scope.metrics);

              for (const metric of scope.metrics) {
                for (const point of metric.histogram?.dataPoints ?? metric.sum?.dataPoints ?? []) {
                  point.attributes = Array.filter(point.attributes ?? [], ({ key }) =>
                    fields.has(key),
                  );
                }
              }
            }
          }

          return measured ? encode.metrics(data) : HttpBody.empty;
        },
      });
    }),
  ).pipe(Layer.provide(OtlpSerialization.layerProtobuf));
