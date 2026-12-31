import { Effect, Option } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";
import { observeExit, outcomeOf } from "@cs-grenade/observability/outcome";

import { recordBrowserEvent } from "@/features/observability/browser";

export const observeConversion =
  (format: "webp" | "mp4") =>
  <A, E, R>(convert: Effect.Effect<A, E, R>) =>
    observeExit(convert, (exit, durationMs) =>
      Effect.sync(() => {
        const event = BrowserEvent.cases.conversion.makeOption({
          format,
          outcome: outcomeOf(exit),
          durationMs,
        });

        if (Option.isSome(event)) {
          recordBrowserEvent(event.value);
        }
      }),
    );
