import type { WorkerTelemetry } from "./policy.ts";

import { Logger, References } from "effect";

export const fallbackLogger = (telemetry: WorkerTelemetry) =>
  Logger.make(({ fiber, logLevel, message }) => {
    const annotations = fiber.getRef(References.CurrentLogAnnotations);
    const event = {
      service: telemetry.service,
      message: telemetry.message(Array.isArray(message) ? message[0] : message),
      ...Object.fromEntries(
        Object.entries(annotations).filter(([key]) => telemetry.fields.has(key)),
      ),
    };
    if (logLevel === "Error" || logLevel === "Fatal") console.error(event);
    else if (logLevel === "Warn") console.warn(event);
    else console.info(event);
  });
