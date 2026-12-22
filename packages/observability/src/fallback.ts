import type { WorkerTelemetry } from "./policy.ts";

import { Logger, Record, References } from "effect";

export const fallbackLogger = (telemetry: WorkerTelemetry) =>
  Logger.make(({ fiber, logLevel, message }) => {
    const annotations = fiber.getRef(References.CurrentLogAnnotations);
    const event = {
      service: telemetry.service,
      message: telemetry.safeMessage(globalThis.Array.isArray(message) ? message[0] : message),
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
