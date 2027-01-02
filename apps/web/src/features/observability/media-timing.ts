import { Effect, Option, Random } from "effect";

import { mediaPath } from "@cs-grenade/contracts/media";
import { BrowserEvent } from "@cs-grenade/contracts/observability";

interface MediaResource {
  readonly name: string;
  readonly duration: number;
  readonly initiatorType: string;
  readonly responseStatus: number;
  readonly transferSize: number;
}

const mediaSampleRate = 0.05;

export const mediaEventOf = (
  entry: MediaResource,
  { origin }: { readonly origin: string },
): Option.Option<BrowserEvent> => {
  const { initiatorType: initiator, duration: durationMillis } = entry;
  if (initiator !== "img" && initiator !== "fetch" && initiator !== "video") {
    return Option.none();
  }

  if (!entry.name.startsWith(`${origin}${mediaPath}/`)) {
    return Option.none();
  }

  if (entry.responseStatus >= 400) {
    return Option.some(BrowserEvent.cases.mediaFailure.make({ initiator }));
  }

  const isSampled = entry.transferSize > 0 && Effect.runSync(Random.next) < mediaSampleRate;

  return isSampled
    ? BrowserEvent.cases.media.makeOption({ initiator, durationMillis })
    : Option.none();
};

export const observeMedia = (record: (event: BrowserEvent) => void, signal: AbortSignal) => {
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes("resource")) {
    return;
  }

  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!(entry instanceof PerformanceResourceTiming)) {
        continue;
      }

      const event = mediaEventOf(entry, location);
      if (Option.isSome(event)) {
        record(event.value);
      }
    }
  });

  observer.observe({ type: "resource", buffered: true });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
};
