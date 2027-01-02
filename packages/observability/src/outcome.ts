import { Cause, Clock, Effect, Exit } from "effect";

export const outcomeField = "outcome";

export type Outcome = "success" | "failure" | "interrupted";

export const outcomeOf = (exit: Exit.Exit<unknown, unknown>): Outcome =>
  Exit.match(exit, {
    onSuccess: () => "success",
    onFailure: (cause) => (Cause.hasInterruptsOnly(cause) ? "interrupted" : "failure"),
  });

export const observeExit = <A, E, R, X>(
  effect: Effect.Effect<A, E, R>,
  onExit: (exit: Exit.Exit<A, E>, elapsedMillis: number) => Effect.Effect<void, never, X>,
): Effect.Effect<A, E, R | X> =>
  Effect.gen(function* () {
    const start = yield* Clock.currentTimeMillis;

    return yield* Effect.onExit(effect, (exit) =>
      Effect.gen(function* () {
        const end = yield* Clock.currentTimeMillis;

        return yield* onExit(exit, end - start);
      }),
    );
  });
