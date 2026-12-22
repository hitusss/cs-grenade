import { Effect, Layer } from "effect";
import { HttpEffect, HttpRouter } from "effect/http";

import { Database } from "@cs-grenade/db";

import { unavailableResponse } from "@/http/unavailable";
import { Auth } from "./auth.ts";
import { operations } from "./telemetry-names.ts";

const AuthServices = Layer.provide(Auth.layer, Database.layer);

export const AuthRoutes = HttpRouter.add(
  "*",
  "/api/auth/*",
  Effect.gen(function* () {
    const auth = yield* Auth;
    return yield* HttpEffect.fromWebHandler(auth.handler).pipe(Effect.withSpan(operations.auth));
  }).pipe(Effect.provide(AuthServices), Effect.catchTag("ConfigError", unavailableResponse)),
);
