---
name: test-effects-with-effect-vitest
subject: >-
  Tests whose code under test returns an Effect, including mutation
  workflows, Zero mutators and HTTP handlers.
requirement: >-
  Write them with `@effect/vitest`: `it.effect` (or `it.live` and
  `it.layer` where they fit) around an `Effect.gen` body, `assert` from
  `@effect/vitest` for values, and `deepStrictEqual` from
  `@effect/vitest/utils` for errors and causes. Do not run the Effect yourself
  inside a plain `vitest` test with `Effect.runPromise`, `Effect.runSync` or
  `ManagedRuntime`, and do not mix `expect` into an `it.effect` body.
applicability: >-
  Does not apply to tests of plain functions that return no Effect, to
  browser-mode tests that render React components and drive them through
  the page, or to Playwright specs; those use their runner's own `test` and
  `expect`.
purpose: >-
  `it.effect` provides `TestClock` and the test services, scopes and
  interrupts the test's fibers, and reports a failure with its full Cause, so
  a test reads as one Effect from setup to assertion. A test that runs the
  Effect itself loses the test clock, leaks fibers past the test, and reports
  a rejected promise instead of the typed failure.
---

```ts
// Instead of
import { expect, it } from "vitest";

it("refuses an expired Invite", async () => {
  const exit = await Effect.runPromiseExit(Effect.provide(openInvite(inviteId), layer));
  expect(Exit.isFailure(exit)).toBe(true);
});

// Write
import { it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";

it.effect("refuses an expired Invite", () =>
  Effect.gen(function* () {
    yield* TestClock.adjust("8 days");
    const error = yield* Effect.flip(openInvite(inviteId));

    deepStrictEqual(error, new InviteExpired({ inviteId }));
  }).pipe(Effect.provide(layer)),
);
```
