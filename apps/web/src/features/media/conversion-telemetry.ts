import { Effect } from "effect";

import { observeExit, outcomeOf } from "@cs-grenade/observability/outcome";

import { recordBrowserEvent } from "@/features/observability/browser";

export const observeConversion =
  (format: "webp" | "mp4") =>
  <A, E, R>(convert: Effect.Effect<A, E, R>) =>
    observeExit(convert, (exit, durationMs) =>
      Effect.sync(() =>
        recordBrowserEvent({ type: "conversion", format, outcome: outcomeOf(exit), durationMs }),
      ),
    );
