import type { SetupStatus } from "@cs-grenade/contracts/ownership";

import { Context, Effect, Layer, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { instance } from "@cs-grenade/db/schema";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class SetupStatusError extends Schema.TaggedError<
  SetupStatusError,
  { readonly brand: unique symbol }
>()("SetupStatusError", { cause: Schema.Defect() }) {}

export class Ownership extends Context.Service<
  Ownership,
  {
    readonly setupStatus: Effect.Effect<SetupStatus, SetupStatusError>;
  }
>()("@cs-grenade/server/features/ownership/Ownership") {
  static readonly layer = Layer.effect(
    Ownership,
    Effect.gen(function* () {
      const database = yield* Database;
      const setupStatus = Effect.gen(function* () {
        const owners = yield* Effect.tryPromise({
          try: () => database.select({ id: instance.id }).from(instance).limit(1),
          catch: (cause) => new SetupStatusError({ cause }),
        });
        return { claimed: owners.length > 0 };
      }).pipe(observeOperation(operations.setup), Effect.withSpan(operations.setup));
      return Ownership.of({ setupStatus });
    }),
  );
}
