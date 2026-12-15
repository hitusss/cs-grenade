import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { ServerApi } from "@cs-grenade/contracts/api";

export const SystemHandlers = HttpApiBuilder.group(ServerApi, "system", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ status: "ok" as const })),
);
