import { ManagedRuntime } from "effect";
import { expect, test } from "vite-plus/test";

import { runtime } from "@/lib/api";

test("the API client can be imported during server rendering without a window", () => {
  expect(globalThis).not.toHaveProperty("window");
  expect(ManagedRuntime.isManagedRuntime(runtime)).toBe(true);
});
