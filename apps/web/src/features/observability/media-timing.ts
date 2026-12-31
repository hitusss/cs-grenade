import { Effect, Option, Random } from "effect";

import { BrowserEvent } from "@cs-grenade/contracts/observability";

interface MediaResource {
  readonly name: string;
  readonly duration: number;
  readonly initiatorType: string;
  readonly responseStatus: number;
  readonly transferSize: number;
  readonly decodedBodySize: number;
}

function mediaDeliveryOf(entry: MediaResource) {
  if (entry.responseStatus >= 400) {
    return "error";
  } else if (entry.transferSize > 0) {
    return "network";
  } else if (entry.decodedBodySize > 0) {
    return "cache";
  } else {
    return "unknown";
  }
}

export function mediaTimingOf(entry: MediaResource, origin: string): Option.Option<BrowserEvent> {
  const { initiatorType: initiator, duration: durationMs } = entry;
  if (initiator !== "img" && initiator !== "fetch" && initiator !== "video") {
    return Option.none();
  }

  if (!entry.name.startsWith(`${origin}/api/media/`)) {
    return Option.none();
  }

  return BrowserEvent.cases.media.makeOption({
    initiator,
    delivery: mediaDeliveryOf(entry),
    durationMs,
  });
}

const mediaSampleRate = 0.05;

export function observeMedia(record: (event: BrowserEvent) => void, signal: AbortSignal) {
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes("resource")) {
    return;
  }

  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!(entry instanceof PerformanceResourceTiming)) {
        continue;
      }

      const timing = mediaTimingOf(entry, location.origin);
      if (Option.isSome(timing) && Effect.runSync(Random.next) < mediaSampleRate) {
        record(timing.value);
      }
    }
  });

  observer.observe({ type: "resource", buffered: true });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}
