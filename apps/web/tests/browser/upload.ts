import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { browserTelemetryPath } from "@cs-grenade/contracts/observability";

import { ApiClient } from "@/lib/api";

export const upload = vi.fn<typeof fetch>();

export const report = vi.fn<typeof fetch>();

export const uploadLayer = ApiClient.layer.pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(Layer.succeed(FetchHttpClient.Fetch, upload)),
);

export const uploaded = (n: number) =>
  Response.json({ id: `00000000-0000-4000-8000-${globalThis.String(n).padStart(12, "0")}` });

const fetchAsset = globalThis.fetch;

const fakeServer: typeof fetch = (input, init) => {
  const url = input instanceof globalThis.Request ? input.url : input;
  const { pathname } = new URL(url, window.location.href);

  if (pathname === browserTelemetryPath) {
    return report(input, init);
  } else if (pathname.startsWith("/api/")) {
    return upload(input, init);
  } else {
    return fetchAsset(input, init);
  }
};

beforeEach(() => {
  upload.mockReset();
  report.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fakeServer);
});

afterEach(() => vi.unstubAllGlobals());
