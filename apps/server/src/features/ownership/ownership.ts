import { Array, Effect, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { instance } from "@cs-grenade/db/schema/access";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

class SetupStatusError extends Schema.TaggedError<
  SetupStatusError,
  { readonly brand: unique symbol }
>()("SetupStatusError", { cause: Schema.Defect() }) {}

export const ownershipErrors = {
  [SetupStatusError.identifier]: "database",
} as const;

export const setupStatus = Effect.gen(function* () {
  const database = yield* Database;
  const owners = yield* Effect.tryPromise({
    try: () => database.select({ id: instance.id }).from(instance).limit(1),
    catch: (cause) => new SetupStatusError({ cause }),
  });

  return { claimed: Array.isReadonlyArrayNonEmpty(owners) };
}).pipe(observeOperation.ownership.setup, Effect.withSpan(operations.setup));
