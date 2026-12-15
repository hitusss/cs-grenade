import { Effect, Schema } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { Database } from "@cs-grenade/db";
import { instance } from "@cs-grenade/db/schema";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class SetupStatusError extends Schema.TaggedError<
  SetupStatusError,
  { readonly brand: unique symbol }
>()("SetupStatusError", {
  cause: Schema.Defect(),
}) {}

const setupStatus = Effect.fn(operations.setup)(function* () {
  const database = yield* Database;
  const owners = yield* Effect.tryPromise({
    try: () => database.select({ id: instance.id }).from(instance).limit(1),
    catch: (cause) => new SetupStatusError({ cause }),
  }).pipe(observeOperation(operations.setup));
  return { claimed: owners.length > 0 };
});

export const OwnershipHandlers = HttpApiBuilder.group(ServerApi, "ownership", (handlers) =>
  handlers.handle("setupStatus", () =>
    setupStatus().pipe(Effect.provide(Database.layer), Effect.orDie),
  ),
);
