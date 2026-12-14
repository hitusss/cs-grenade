import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import { recordBrowserEvent } from "./browser";

export const observeConversion =
  (format: "webp" | "mp4") =>
  <A, E, R>(convert: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const start = yield* Clock.currentTimeMillis;
      return yield* convert.pipe(
        Effect.onExit((exit) =>
          Effect.gen(function* () {
            const durationMs = (yield* Clock.currentTimeMillis) - start;
            const outcome = Exit.isSuccess(exit)
              ? "success"
              : Cause.hasInterruptsOnly(exit.cause)
                ? "interrupted"
                : "failure";
            recordBrowserEvent({ type: "conversion", format, outcome, durationMs });
          }),
        ),
      );
    });
