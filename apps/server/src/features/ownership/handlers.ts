import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";
import { Database } from "@cs-grenade/db";

import { limitRequests } from "@/http/limit-requests";
import { unavailable } from "@/http/unavailable";
import { setupStatus } from "./ownership.ts";

export const OwnershipHandlers = HttpApiBuilder.group(ServerApi, "ownership", (handlers) =>
  handlers.handle("setupStatus", () =>
    setupStatus.pipe(
      Effect.provide(Database.layer),
      Effect.catchTag(["ConfigError", "AdmissionPersistenceError"], unavailable),
      limitRequests,
    ),
  ),
);
