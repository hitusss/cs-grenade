import type { BrowserEvent } from "@cs-grenade/contracts/observability";

type MediaResource = Pick<
  PerformanceResourceTiming,
  "name" | "duration" | "initiatorType" | "responseStatus" | "transferSize" | "decodedBodySize"
>;

export function mediaTiming(entry: MediaResource, origin: string): BrowserEvent | undefined {
  const { initiatorType: initiator, duration: durationMs } = entry;
  if (initiator !== "img" && initiator !== "fetch" && initiator !== "video") return;
  if (!entry.name.startsWith(`${origin}/api/media/`) || durationMs > 3_600_000) return;
  const delivery =
    entry.responseStatus >= 400
      ? "error"
      : entry.transferSize > 0
        ? "network"
        : entry.decodedBodySize > 0
          ? "cache"
          : "unknown";
  return { type: "media", initiator, delivery, durationMs };
}

const mediaSampleRate = 0.05;

export function observeMedia(record: (event: BrowserEvent) => void, signal: AbortSignal) {
  if (!globalThis.PerformanceObserver?.supportedEntryTypes?.includes("resource")) return;
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!(entry instanceof PerformanceResourceTiming)) continue;
      const event = mediaTiming(entry, location.origin);
      if (event && Math.random() < mediaSampleRate) record(event);
    }
  });
  observer.observe({ type: "resource", buffered: true });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
}
