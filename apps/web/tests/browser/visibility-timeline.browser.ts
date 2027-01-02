import { expect, test, vi } from "vite-plus/test";

import { visibilityTimeline } from "@/features/observability/visibility-timeline";

test("an interaction counts as hidden if its tab left the screen before it finished", () => {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const now = vi.spyOn(performance, "now");
  const ended = new AbortController();
  const timeline = visibilityTimeline(ended.signal);
  const change = (state: DocumentVisibilityState, timeMillis: number) => {
    visibility.mockReturnValue(state);
    now.mockReturnValueOnce(timeMillis);
    document.dispatchEvent(new Event("visibilitychange"));
  };

  change("hidden", 1000);
  change("visible", 5000);
  ended.abort();
  visibility.mockRestore();
  now.mockRestore();

  expect(timeline.wasHiddenDuring({ startTime: 500, duration: 200 })).toBe(false);
  expect(timeline.wasHiddenDuring({ startTime: 900, duration: 4200 })).toBe(true);
  expect(timeline.wasHiddenDuring({ startTime: 2000, duration: 1000 })).toBe(true);
  expect(timeline.wasHiddenDuring({ startTime: 5100, duration: 50 })).toBe(false);
});
