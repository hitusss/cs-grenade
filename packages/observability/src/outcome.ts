import { Cause, Clock, Effect, Exit } from "effect";

export const outcomeField = "outcome";

export type Outcome = "success" | "failure" | "interrupted";

export const outcomeOf = (exit: Exit.Exit<unknown, unknown>): Outcome =>
  Exit.isSuccess(exit)
    ? "success"
    : Cause.hasInterruptsOnly(exit.cause)
      ? "interrupted"
      : "failure";

export const observeExit = <A, E, R, X>(
  effect: Effect.Effect<A, E, R>,
  onExit: (exit: Exit.Exit<A, E>, elapsedMs: number) => Effect.Effect<void, never, X>,
): Effect.Effect<A, E, R | X> =>
  Effect.gen(function* () {
    const start = yield* Clock.currentTimeMillis;
    return yield* effect.pipe(
      Effect.onExit((exit) =>
        Effect.flatMap(Clock.currentTimeMillis, (end) => onExit(exit, end - start)),
      ),
    );
  });
