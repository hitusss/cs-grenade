import { Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { afterEach, beforeEach, vi } from "vite-plus/test";

import { ApiClient } from "@/lib/api";

export const upload = vi.fn<typeof fetch>();

export const uploadLayer = ApiClient.layer.pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(Layer.succeed(FetchHttpClient.Fetch, upload)),
);

export const uploaded = (n: number) =>
  Response.json({ id: `00000000-0000-4000-8000-${globalThis.String(n).padStart(12, "0")}` });

beforeEach(() => {
  upload.mockReset();
  vi.stubGlobal("fetch", upload);
});

afterEach(() => vi.unstubAllGlobals());
