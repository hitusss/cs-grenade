import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { apiPrefix } from "./api-prefix.ts";

const healthRoute = "/health";

export const healthPath = `${apiPrefix}${healthRoute}`;

export const System = HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", healthRoute, {
    success: Schema.Struct({ status: Schema.Literal("ok") }),
  }),
);
