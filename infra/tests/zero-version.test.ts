import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";

import { zeroImage } from "../src/zero.ts";

test("zero-cache runs the same Zero version as the clients", () => {
  const workspace = readFileSync(join(import.meta.dirname, "../../pnpm-workspace.yaml"), "utf8");
  const clientVersion = /^\s+"@rocicorp\/zero":\s*(\S+)\s*$/m.exec(workspace)?.[1];

  expect(clientVersion).toMatch(/^\d+\.\d+\.\d+$/);
  expect(zeroImage).toBe(`docker.io/rocicorp/zero:${clientVersion}`);
});
