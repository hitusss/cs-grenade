import { Cause, Predicate } from "effect";

import { durationMsField, operationField, slowDependency } from "./dependency.ts";
import { outcomeField } from "./outcome.ts";

export const requestDuration = "http.server.request.duration";
export const requestFailed = "Worker request failed";
export const slowRequest = "Slow Worker request";

export const requestFields = {
  method: "http.request.method",
  route: "http.route",
  status: "http.response.status_code",
  scheme: "url.scheme",
  errorType: "error.type",
  errorCategory: "error.category",
  durationMs: durationMsField,
  interrupted: "effect.fiber.interrupted",
} as const;

export type ErrorCategory =
  | "configuration"
  | "auth"
  | "database"
  | "storage"
  | "sync"
  | "rendering"
  | "upstream";

interface Policy {
  operations?: readonly string[];
  fields?: readonly string[];
  messages?: readonly string[];
  metrics?: readonly string[];
  expected?: ReadonlySet<string>;
  errors?: Readonly<Record<string, ErrorCategory>>;
}

export const workerTelemetry = (
  service: "web" | "server" | "zero-cache" | "browser",
  policy: Policy = {},
) => {
  const categories = new Map(Object.entries(policy.errors ?? {}));
  const requestSpan = `${service}.fetch`;
  const fields = new Set([
    ...Object.values(requestFields),
    operationField,
    outcomeField,
    ...(policy.fields ?? []),
  ]);
  const messages = new Set([
    requestFailed,
    slowRequest,
    slowDependency,
    ...(policy.messages ?? []),
  ]);
  return {
    service,
    requestSpan,
    fields,
    operations: new Set([requestSpan, ...(policy.operations ?? [])]),
    metrics: new Set([requestDuration, ...(policy.metrics ?? [])]),
    expected: policy.expected ?? new Set<string>(),
    message: (value: unknown) =>
      Predicate.isString(value) && messages.has(value) ? value : "Application event",
    errorCategory: (type: unknown) =>
      Predicate.isString(type) ? (categories.get(type) ?? "internal") : "internal",
    errorType: (cause: Cause.Cause<unknown>) => {
      const error = Cause.squash(cause);
      for (const tag of categories.keys()) if (Predicate.isTagged(error, tag)) return tag;
      return "internal";
    },
  };
};

export type WorkerTelemetry = ReturnType<typeof workerTelemetry>;
