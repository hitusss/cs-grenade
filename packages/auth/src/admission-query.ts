import type { OperationName } from "@cs-grenade/observability/operation-name";

import { Schema } from "effect";

import { runStatement } from "@cs-grenade/observability/dependency";

export class AdmissionPersistenceError extends Schema.TaggedError<
  AdmissionPersistenceError,
  { readonly brand: unique symbol }
>()("AdmissionPersistenceError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const admissionPersistenceErrors = {
  [AdmissionPersistenceError.identifier]: "database",
} as const;

export const admissionQuery = <A>(operation: OperationName, run: () => Promise<A>) =>
  runStatement(operation, {
    run,
    onError: (cause) => new AdmissionPersistenceError({ operation, cause }),
  });
