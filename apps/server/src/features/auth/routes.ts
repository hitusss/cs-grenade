import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { Database } from "@cs-grenade/db";

import { limitRequests, tooManyRequestsResponse } from "@/http/limit-requests";
import { unavailableResponse } from "@/http/unavailable";
import { Auth } from "./auth.ts";
import { respondToAuth } from "./handlers.ts";

const AuthServices = Layer.provide(Auth.layer, Database.layer);

const authResponse = respondToAuth.pipe(
  Effect.provide(AuthServices),
  Effect.catchTag("ConfigError", unavailableResponse),
);

const limitedAuthResponse = authResponse.pipe(
  limitRequests,
  Effect.catchTag("TooManyRequests", () => tooManyRequestsResponse),
);

export const AuthRoutes = Layer.merge(
  HttpRouter.add("GET", "/api/auth/get-session", authResponse),
  HttpRouter.add("*", "/api/auth/*", limitedAuthResponse),
);
