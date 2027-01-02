import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { expect, test } from "vite-plus/test";

import { ServiceUnavailable } from "@cs-grenade/contracts/service-unavailable";

import { mediaSaveErrorMessage } from "@/features/media/media-save-error-message";

test("an upload that the Server could not finish names the trace to look up", () => {
  expect(mediaSaveErrorMessage(new ServiceUnavailable({ traceId: "4bf92f35" }))).toBe(
    "The upload service is unavailable. Try again later, or ask the Owner to look up trace ID 4bf92f35.",
  );
});

it.effect("an upload that crashed the Server names the status and the trace to look up", () =>
  Effect.gen(function* () {
    const crashed = new Response(null, { status: 500, headers: { "x-trace-id": "4bf92f35" } });
    const failure = yield* HttpClient.get("https://web.test/api/media").pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flip,
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, async () => crashed),
    );

    assert.strictEqual(
      mediaSaveErrorMessage(failure),
      "The upload returned an unexpected HTTP status (500). Try saving again later, or ask the Owner to look up trace ID 4bf92f35.",
    );
  }),
);
