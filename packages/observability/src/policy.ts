import { Array, Cause, Option, Predicate, Record } from "effect";

import { crashAttributesOf, crashFields } from "./crash.ts";
import { dependencyField, durationMsField, operationField, slowDependency } from "./dependency.ts";
import { errorCodeAttributesOf, errorCodeField } from "./error-code.ts";
import { outcomeField } from "./outcome.ts";

const requestFailures = {
  configuration:
    "Worker request failed because configuration could not be loaded. Check the Worker bindings.",
  auth: "Worker request failed because authentication could not be completed. Inspect the authentication operation in the request trace.",
  database:
    "Worker request failed because a database operation failed. Inspect the database operation in the request trace.",
  storage:
    "Worker request failed because a storage operation failed. Inspect the storage operation in the request trace.",
  sync: "Worker request failed because sync could not complete. Inspect the sync operation in the request trace.",
  rendering:
    "Worker request failed because the page could not be rendered. Inspect the rendering operation in the request trace.",
  upstream:
    "Worker request failed because an upstream request failed. Inspect the upstream request trace.",
  internal:
    "Worker request failed unexpectedly. Check the request trace for the failing operation.",
} satisfies globalThis.Record<ErrorCategory | "internal", string>;

export const slowRequestMillis = 2000;

export const slowRequest = `Worker request took at least ${slowRequestMillis / 1000} seconds. Check the request trace for slow operations.`;

export const requestFields = {
  method: "http.request.method",
  route: "http.route",
  status: "http.response.status_code",
  scheme: "url.scheme",
  errorType: "error.type",
  errorCategory: "error.category",
  errorCode: errorCodeField,
  durationMs: durationMsField,
  interrupted: "effect.fiber.interrupted",
} as const;

export const failureAttributesOf = (failure: { readonly _tag: string }) => ({
  [requestFields.errorType]: failure._tag,
  ...errorCodeAttributesOf(failure),
});

type ErrorCategory =
  | "configuration"
  | "auth"
  | "database"
  | "storage"
  | "sync"
  | "rendering"
  | "upstream";

interface TelemetryPolicy {
  readonly fields?: ReadonlyArray<string>;
  readonly messages?: ReadonlyArray<string>;
  readonly metrics?: ReadonlyArray<string>;
  readonly expectedErrors?: ReadonlySet<string>;
  readonly expectedSlow?: ReadonlySet<`${string} /${string}`>;
  readonly failureMessages?: Readonly<globalThis.Record<string, string>>;
  readonly errors?: Readonly<globalThis.Record<string, ErrorCategory>>;
}

export const workerTelemetry = (
  service: "web" | "server" | "zero-cache" | "browser",
  policy: TelemetryPolicy = {},
) => {
  const failureMessages = { ...policy.failureMessages };
  const categories = { ...policy.errors };
  const tags = Record.keys(categories);
  const expectedErrors = policy.expectedErrors ?? new globalThis.Set<string>();
  const expectedSlow: ReadonlySet<string> = policy.expectedSlow ?? new globalThis.Set<string>();
  const knownErrors = new globalThis.Set([...tags, ...expectedErrors]);
  const requestSpan = `${service}.fetch`;
  const fields = new globalThis.Set([
    ...Record.values(requestFields),
    ...Record.values(crashFields),
    dependencyField,
    operationField,
    outcomeField,
    ...(policy.fields ?? []),
  ]);
  const messages = new globalThis.Set([
    ...Record.values(requestFailures),
    ...Record.values(failureMessages),
    slowRequest,
    slowDependency,
    ...(policy.messages ?? []),
  ]);

  const errorType = (cause: Cause.Cause<unknown>) => {
    const error = Cause.squash(cause);
    const matchingTag = Array.findFirst(knownErrors, (tag) => Predicate.isTagged(error, tag));

    return Option.getOrElse(matchingTag, () => "internal");
  };

  const causeAttributesOf = (cause: Cause.Cause<unknown>): globalThis.Record<string, string> => {
    if (Cause.hasInterruptsOnly(cause)) {
      return {};
    }

    const type = errorType(cause);
    const error = Cause.squash(cause);

    return {
      [requestFields.errorType]: type,
      ...errorCodeAttributesOf(error),
      ...(type === "internal" ? crashAttributesOf(error) : {}),
    };
  };

  return {
    service,
    requestSpan,
    fields,
    metrics: new globalThis.Set(policy.metrics),
    expectedErrors,
    knownErrors,
    isExpectedSlow: ({ method, route }: { readonly method: string; readonly route: string }) =>
      expectedSlow.has(`${method} ${route}`),
    safeMessage: (value: unknown) =>
      Predicate.isString(value) && messages.has(value) ? value : "Application event",
    failureMessage: (type: unknown, category: ErrorCategory | "internal") => {
      const message = Predicate.isString(type) ? Record.get(failureMessages, type) : Option.none();

      return Option.getOrElse(message, () => requestFailures[category]);
    },
    errorCategory: (type: unknown): ErrorCategory | "internal" => {
      const category = Predicate.isString(type) ? Record.get(categories, type) : Option.none();

      return Option.getOrElse(category, () => "internal");
    },
    causeAttributesOf,
  };
};

export type WorkerTelemetry = ReturnType<typeof workerTelemetry>;
