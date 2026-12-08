import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import { ServerApi } from "@cs-grenade/contracts/api";

export const SystemHandlers = HttpApiBuilder.group(ServerApi, "system", (handlers) =>
  handlers.handle("health", () => Effect.succeed({ status: "ok" as const })),
);
