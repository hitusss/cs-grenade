import type { WorkerTelemetry } from "./policy.ts";

import { Context, Logger, Option, Record, References, Tracer } from "effect";

export const fallbackLogger = (telemetry: WorkerTelemetry) =>
  Logger.make(({ fiber, logLevel, message }) => {
    const annotations = fiber.getRef(References.CurrentLogAnnotations);
    const span = Context.getOption(fiber.context, Tracer.ParentSpan);
    const event = {
      service: telemetry.service,
      message: telemetry.safeMessage(globalThis.Array.isArray(message) ? message[0] : message),
      ...Option.match(span, {
        onNone: () => ({}),
        onSome: ({ traceId }) => ({ trace_id: traceId }),
      }),
      ...Record.filter(annotations, (_, key) => telemetry.fields.has(key)),
    };

    if (logLevel === "Error" || logLevel === "Fatal") {
      console.error(event);
    } else if (logLevel === "Warn") {
      console.warn(event);
    } else {
      console.info(event);
    }
  });
