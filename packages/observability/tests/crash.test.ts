import { expect, test } from "vite-plus/test";

import { crashAttributesOf } from "../src/crash.ts";

const crashWith = (stack: string, { message = "private-canary" } = {}) => {
  const error = new TypeError(message);
  error.stack = stack;

  return crashAttributesOf(error);
};

test("only the lines that name code survive from a stack", () => {
  const message = "private-canary\n    at private (canary.js:1:1)";

  expect(
    crashWith(
      `TypeError: ${message}
    at Object.fetch (worker.js:10:5)
    at async Promise.all (index 0)
    at new Radar (file:///bundle/worker.js:20:7)
    at worker.js:30:9
    private-canary`,
      { message },
    ),
  ).toEqual({
    "error.name": "TypeError",
    "error.frames":
      "at Object.fetch (worker.js:10:5)\nat new Radar (file:///bundle/worker.js:20:7)\nat worker.js:30:9",
  });
});

test("a custom error name or a thrown value never carries data into telemetry", () => {
  const error = new Error("private-canary");
  error.name = "private canary: 42";

  expect(crashAttributesOf(error)["error.name"]).toBe("Error");
  expect(crashAttributesOf("private-canary")).toEqual({});
});
