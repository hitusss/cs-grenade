import { Effect } from "effect";
import { HttpEffect, HttpRouter } from "effect/http";

import { AuthServices } from "@/http/request-services";
import { unavailableResponse } from "@/http/unavailable";
import { operations } from "@/telemetry-names";
import { Auth } from "./auth.ts";

export const AuthRoutes = HttpRouter.add(
  "*",
  "/api/auth/*",
  Effect.gen(function* () {
    const auth = yield* Auth;
    return yield* HttpEffect.fromWebHandler(auth.handler).pipe(Effect.withSpan(operations.auth));
  }).pipe(Effect.provide(AuthServices), Effect.catchTag("ConfigError", unavailableResponse)),
);
