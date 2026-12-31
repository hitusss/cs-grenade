import type { AuthOperation } from "./telemetry-names.ts";

import { Effect, Schema } from "effect";

import { database, observeDependency } from "@cs-grenade/observability/dependency";

export class AdmissionPersistenceError extends Schema.TaggedError<
  AdmissionPersistenceError,
  { readonly brand: unique symbol }
>()("AdmissionPersistenceError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const admissionPersistenceErrors = {
  [AdmissionPersistenceError.identifier]: "database",
} as const;

export const admissionQuery = <A>(operation: AuthOperation, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AdmissionPersistenceError({ operation, cause }),
  }).pipe(observeDependency(database, { operation }), Effect.withSpan(operation));
