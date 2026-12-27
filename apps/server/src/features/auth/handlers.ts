import { Effect } from "effect";
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/http";

import { readBody } from "@/http/read-body";
import { Auth } from "./auth.ts";
import { operations } from "./telemetry-names.ts";

const maxBodyBytes = 64 * 1024;

export const respondToAuth = Effect.gen(function* () {
  const auth = yield* Auth;
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (request.method === "GET" || request.method === "HEAD") {
    return yield* HttpEffect.fromWebHandler(auth.handler);
  } else {
    const bytes = yield* readBody(request, { maxBytes: maxBodyBytes });
    const body = bytes.byteLength === 0 ? null : bytes;

    return yield* HttpEffect.fromWebHandler(({ url, method, headers }) =>
      auth.handler(new globalThis.Request(url, { method, headers, body })),
    );
  }
}).pipe(
  Effect.catchTag("BodyTooLarge", () => Effect.succeed(HttpServerResponse.empty({ status: 413 }))),
  Effect.withSpan(operations.auth),
);
