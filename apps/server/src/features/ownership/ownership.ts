import type { SetupStatus } from "@cs-grenade/contracts/ownership";

import { Array, Context, Effect, Layer, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { instance } from "@cs-grenade/db/schema/access";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

export class SetupStatusError extends Schema.TaggedError<
  SetupStatusError,
  { readonly brand: unique symbol }
>()("SetupStatusError", { cause: Schema.Defect() }) {}

export const ownershipErrors = {
  [SetupStatusError.identifier]: "database",
} as const;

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

        return { claimed: Array.isReadonlyArrayNonEmpty(owners) };
      }).pipe(observeOperation.setup, Effect.withSpan(operations.setup));

      return Ownership.of({ setupStatus });
    }),
  );
}
