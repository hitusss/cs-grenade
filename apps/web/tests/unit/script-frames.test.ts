import { Array } from "effect";
import { expect, test } from "vite-plus/test";

import { scriptFramesOf } from "@/features/observability/script-frames";

const origin = "https://web.test";

const errorWith = (stack: string) => Object.assign(new Error("private-canary"), { stack });

test("an exception is located in our own scripts, whichever browser wrote the stack", () => {
  const chromium = errorWith(
    `TypeError: private-canary\n    at save (${origin}/assets/map-page-BhwqiASv.js:12:3456)\n    at ${origin}/assets/api-CYX9A0KY.js:1:99`,
  );
  const firefox = errorWith(`save@${origin}/assets/map-page-BhwqiASv.js:12:3456\n`);

  expect(scriptFramesOf(chromium, { origin })).toEqual([
    "map-page-BhwqiASv.js:12:3456",
    "api-CYX9A0KY.js:1:99",
  ]);
  expect(scriptFramesOf(firefox, { origin })).toEqual(["map-page-BhwqiASv.js:12:3456"]);
});

test("page addresses, extensions and other origins never become frames", () => {
  const error = errorWith(
    Array.join(
      [
        "Error: private-canary",
        `    at ${origin}/invite/private-canary:1:1`,
        `    at ${origin}/assets/private canary.js:1:1`,
        "    at chrome-extension://private-canary/assets/inject.js:1:1",
        "    at https://other.test/assets/private-canary.js:1:1",
      ],
      "\n",
    ),
  );

  expect(scriptFramesOf(error, { origin })).toEqual([]);
  expect(scriptFramesOf("private-canary", { origin })).toEqual([]);
});
