import { Effect, Layer } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { Database } from "@cs-grenade/db";

import { limitRequests } from "@/http/limit-requests";
import { unavailable } from "@/http/unavailable";
import { Ownership } from "./ownership.ts";

const OwnershipServices = Layer.provide(Ownership.layer, Database.layer);

export const OwnershipHandlers = HttpApiBuilder.group(ServerApi, "ownership", (handlers) =>
  handlers.handle("setupStatus", () =>
    Ownership.use((ownership) => ownership.setupStatus).pipe(
      Effect.provide(OwnershipServices),
      Effect.catchTag(["ConfigError", "SetupStatusError"], unavailable),
      limitRequests,
    ),
  ),
);
