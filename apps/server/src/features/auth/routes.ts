import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { Database } from "@cs-grenade/db";

import { unavailableResponse } from "@/http/unavailable";
import { Auth } from "./auth.ts";
import { respondToAuth } from "./handlers.ts";

const AuthServices = Layer.provide(Auth.layer, Database.layer);

export const AuthRoutes = HttpRouter.add(
  "*",
  "/api/auth/*",
  respondToAuth.pipe(
    Effect.provide(AuthServices),
    Effect.catchTag("ConfigError", unavailableResponse),
  ),
);
