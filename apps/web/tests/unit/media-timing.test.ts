import { Array, Option } from "effect";
import { expect, test } from "vite-plus/test";

import { mediaEventOf } from "@/features/observability/media-timing";

const origin = "https://web.test";

const load = {
  name: `${origin}/api/media/00000000-0000-4000-8000-000000000001`,
  duration: 120,
  initiatorType: "img",
  responseStatus: 200,
  transferSize: 2048,
};

const repeated = (entry: typeof load) =>
  Array.getSomes(Array.makeBy(500, () => mediaEventOf(entry, { origin })));

test("every media file that fails to load is reported", () => {
  const failures = repeated({ ...load, responseStatus: 503, transferSize: 300 });

  expect(failures).toHaveLength(500);
  expect(failures[0]).toEqual({ type: "mediaFailure", initiator: "img" });
});

test("loads from the network are sampled, and cached ones aren't timed", () => {
  const downloads = repeated(load);

  expect(downloads.length).toBeGreaterThan(0);
  expect(downloads.length).toBeLessThan(100);
  expect(downloads[0]).toEqual({ type: "media", initiator: "img", durationMillis: 120 });
  expect(repeated({ ...load, transferSize: 0 })).toEqual([]);
});

test("anything but our media files is ignored", () => {
  const elsewhere = { ...load, name: "https://cdn.test/avatar.png", responseStatus: 404 };

  expect(mediaEventOf(elsewhere, { origin })).toEqual(Option.none());
});
