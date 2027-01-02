import type { ConversionFailure, ConversionFormat } from "@cs-grenade/contracts/observability";

import { Cause, Effect, Exit, Option } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";
import { observeExit } from "@cs-grenade/observability/outcome";

import { recordBrowserEvent, recordBrowserException } from "@/features/observability/browser";

export const observeConversion =
  (format: ConversionFormat) =>
  <A, E extends { readonly reason: { readonly _tag: ConversionFailure } }, R>(
    convert: Effect.Effect<A, E, R>,
  ) =>
    observeExit(convert, (exit, durationMillis) =>
      Effect.sync(() => {
        if (Exit.isSuccess(exit)) {
          const converted = BrowserEvent.cases.conversion.makeOption({ format, durationMillis });
          if (Option.isSome(converted)) {
            recordBrowserEvent(converted.value);
          }

          return;
        }

        const failure = Cause.findErrorOption(exit.cause);
        if (Option.isSome(failure)) {
          const reason = failure.value.reason._tag;
          recordBrowserEvent(BrowserEvent.cases.conversionFailure.make({ format, reason }));
        } else if (!Cause.hasInterruptsOnly(exit.cause)) {
          recordBrowserException("error", Cause.squash(exit.cause));
        }
      }),
    );
