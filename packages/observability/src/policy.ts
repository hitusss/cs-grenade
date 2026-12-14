import * as Cause from "effect/Cause";
import * as Predicate from "effect/Predicate";

export const requestDuration = "http.server.request.duration";
export const requestFailed = "Worker request failed";
export const slowRequest = "Slow Worker request";

export const requestFields = {
  method: "http.request.method",
  route: "http.route",
  status: "http.response.status_code",
  scheme: "url.scheme",
  errorType: "error.type",
  durationMs: "duration_ms",
  interrupted: "effect.fiber.interrupted",
} as const;

interface Policy {
  operations?: readonly string[];
  fields?: readonly string[];
  messages?: readonly string[];
  metrics?: readonly string[];
  expected?: ReadonlySet<string>;
  errors?: readonly string[];
}

export const workerTelemetry = (service: "web" | "server" | "zero-cache", policy: Policy = {}) => {
  const requestSpan = `${service}.fetch`;
  const fields = new Set([...Object.values(requestFields), ...(policy.fields ?? [])]);
  const messages = new Set([requestFailed, slowRequest, ...(policy.messages ?? [])]);
  return {
    service,
    requestSpan,
    fields,
    operations: new Set([requestSpan, ...(policy.operations ?? [])]),
    metrics: new Set([requestDuration, ...(policy.metrics ?? [])]),
    expected: policy.expected ?? new Set<string>(),
    message: (value: unknown) =>
      Predicate.isString(value) && messages.has(value) ? value : "Application event",
    errorType: (cause: Cause.Cause<unknown>) => {
      const error = Cause.squash(cause);
      return policy.errors?.find((tag) => Predicate.isTagged(error, tag)) ?? "internal";
    },
  };
};

export type WorkerTelemetry = ReturnType<typeof workerTelemetry>;
