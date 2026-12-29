import { assert, it } from "@effect/vitest";
import { Effect, Metric, Option } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { database, observeDependency } from "../src/dependency.ts";
import { errorCodeOf } from "../src/error-code.ts";

const failure = (code: string) => new Error("private-canary", { cause: { code } });

describe("Error codes", () => {
  test("a PostgreSQL or system code is found behind the errors that wrap it", () => {
    expect(errorCodeOf(new Error("query", { cause: failure("40001") }))).toEqual(
      Option.some("40001"),
    );
    expect(errorCodeOf(failure("ECONNREFUSED"))).toEqual(Option.some("ECONNREFUSED"));
  });

  test("anything that does not look like a code stays out of telemetry", () => {
    const circular: { cause?: unknown } = {};
    circular.cause = circular;

    for (const error of [failure("private-canary"), circular, { code: 42 }, "40001", null]) {
      expect(errorCodeOf(error)).toEqual(Option.none());
    }
  });

  it.effect("a failed database operation is measured with its code", () =>
    Effect.gen(function* () {
      yield* Effect.fail(failure("23505")).pipe(
        observeDependency(database, { operation: "Maps.insert" }),
        Effect.flip,
      );

      const [measured] = yield* Metric.snapshot;
      assert.deepInclude(measured?.attributes, {
        operation: "Maps.insert",
        outcome: "failure",
        "error.code": "23505",
      });
    }).pipe(Effect.provideService(Metric.MetricRegistry, new globalThis.Map())),
  );
});
