import { expect, test, vi } from "vite-plus/test";

import worker from "@/worker";

const render = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: render } }));

test.each([
  ["/", "Web.render"],
  ["/api/health", "Web.forward"],
])("classifies transport rejection for %s", async (path, operation) => {
  const cause = new Error("offline");
  const server = vi.fn().mockRejectedValue(cause);
  render.mockRejectedValue(cause);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const request = new Request(`https://web.test${path}`);
    const env = { SERVER: { fetch: server }, BROWSER_LIMIT: { limit: vi.fn() } };
    await expect(worker.fetch(request, env, { waitUntil: vi.fn() })).rejects.toMatchObject({
      _tag: "WebRequestError",
      operation,
      cause,
    });
  } finally {
    log.mockRestore();
  }
});
