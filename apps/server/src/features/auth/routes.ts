import * as Effect from "effect/Effect";
import * as HttpEffect from "effect/http/HttpEffect";
import * as HttpRouter from "effect/http/HttpRouter";

import { RequestServices } from "../../http/request-services.ts";
import { operations } from "../../telemetry-names.ts";
import { Auth } from "./auth.ts";

export const AuthRoutes = HttpRouter.add(
  "*",
  "/api/auth/*",
  Effect.gen(function* () {
    const auth = yield* Auth;
    return yield* HttpEffect.fromWebHandler(auth.handler).pipe(Effect.withSpan(operations.auth));
  }).pipe(Effect.provide(RequestServices)),
);
