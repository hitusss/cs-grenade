import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";

import { OwnershipServices } from "@/http/request-services";
import { unavailable } from "@/http/unavailable";
import { Ownership } from "./ownership.ts";

export const OwnershipHandlers = HttpApiBuilder.group(ServerApi, "ownership", (handlers) =>
  handlers.handle("setupStatus", () =>
    Ownership.use((ownership) => ownership.setupStatus()).pipe(
      Effect.provide(OwnershipServices),
      Effect.catchTag(["ConfigError", "SetupStatusError"], unavailable),
    ),
  ),
);
