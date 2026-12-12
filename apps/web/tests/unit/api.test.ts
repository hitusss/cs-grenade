import { expect, test } from "vite-plus/test";

test("the API client can be imported where there is no window, such as during server rendering", async () => {
  expect(globalThis).not.toHaveProperty("window");
  await expect(import("@/lib/api")).resolves.toHaveProperty("runtime");
});
