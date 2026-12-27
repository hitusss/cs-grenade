import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { vi } from "vite-plus/test";

import { Auth } from "@/features/auth/auth";
import { respondToAuth } from "@/features/auth/handlers";
import { streamedBody } from "./streamed-body.ts";

const kibibyte = new Uint8Array(1024);

const send = Effect.fnUntraced(function* (init: RequestInit) {
  const handler = vi.fn(async (request: globalThis.Request) => {
    const body = await request.text();

    return Response.json({ body, hasBody: request.body !== null });
  });
  const request = new globalThis.Request("http://server.test/api/auth/sign-in/social", init);

  const response = yield* respondToAuth.pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
    Effect.provideService(Auth, Auth.of({ handler, userID: () => Effect.succeed(Option.none()) })),
  );

  return { response: HttpServerResponse.toWeb(response), handler };
});

describe("Auth requests", () => {
  it.effect("reach Better Auth with their method, headers and body", () =>
    Effect.gen(function* () {
      const { response, handler } = yield* send({
        method: "POST",
        headers: { "content-type": "application/json", cookie: "session=1" },
        body: '{"provider":"discord"}',
      });

      const received = yield* Effect.promise(() => response.json());
      assert.deepEqual(received, { body: '{"provider":"discord"}', hasBody: true });

      const request = handler.mock.calls[0]?.[0];
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.headers.get("cookie"), "session=1");
    }),
  );

  it.effect("without a body stay without one", () =>
    Effect.gen(function* () {
      for (const method of ["GET", "POST"]) {
        const { response } = yield* send({ method });
        const received = yield* Effect.promise(() => response.json());
        assert.deepEqual(received, { body: "", hasBody: false });
      }
    }),
  );

  it.effect("with a body over 64 KiB are refused without reading the rest", () =>
    Effect.gen(function* () {
      const body = streamedBody({ chunk: kibibyte, chunks: 1000 });

      const { response, handler } = yield* send(body.init);
      assert.strictEqual(response.status, 413);
      assert.isEmpty(handler.mock.calls);
      assert.strictEqual(body.sent(), 65);
    }),
  );
});
