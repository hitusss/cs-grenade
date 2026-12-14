import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import { ServerApi } from "@cs-grenade/contracts/api";
import { Database } from "@cs-grenade/db";
import { instance } from "@cs-grenade/db/schema";

import { observeOperation } from "../../operation-telemetry.ts";
import { operations } from "../../telemetry-names.ts";

const setupStatus = Effect.gen(function* () {
  const database = yield* Database;
  const owners = yield* Effect.promise(() =>
    database.select({ id: instance.id }).from(instance).limit(1),
  ).pipe(observeOperation(operations.setup));
  return { claimed: owners.length > 0 };
}).pipe(Effect.provide(Database.layer), Effect.orDie, Effect.withSpan(operations.setup));

export const OwnershipHandlers = HttpApiBuilder.group(ServerApi, "ownership", (handlers) =>
  handlers.handle("setupStatus", () => setupStatus),
);
