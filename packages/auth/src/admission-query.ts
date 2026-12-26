import type { AuthOperation } from "./telemetry-names.ts";

import { Effect } from "effect";

import { database, observeDependency } from "@cs-grenade/observability/dependency";

import { AdmissionPersistenceError } from "./admission-repository.ts";

export const admissionQuery = <A>(operation: AuthOperation, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AdmissionPersistenceError({ operation, cause }),
  }).pipe(observeDependency(database, { operation }), Effect.withSpan(operation));
