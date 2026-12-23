import { Array, Option } from "effect";
import { SecureRandom } from "effect/crypto";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { MediaId, mediaUrl } from "@cs-grenade/contracts/media";

import {
  cachedImageSize,
  loadImageSize,
  preloadImage,
  preloadVideos,
} from "@/features/media/preload-media";
import { usePreloadGrenadeLineupMedia } from "@/features/preloading/use-preload-grenade-lineup-media";

const newId = () => MediaId.make(SecureRandom.uuidV4Unsafe());

function trackImages() {
  const images: HTMLImageElement[] = [];
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        const image = document.createElement("img");
        images.push(image);
        Object.defineProperty(image, "src", { writable: true });

        return image;
      }
    },
  );

  return images;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a visible Radar shares a preload, retries a failure and reuses dimensions", async () => {
  const images = trackImages();
  const radar = newId();
  const url = mediaUrl(radar);
  preloadImage(radar);
  const first = loadImageSize(url);
  expect(images).toHaveLength(1);
  expect(images[0]?.fetchPriority).toBe("low");
  expect(images[0]?.src).toBe(url);
  expect(cachedImageSize(url)).toEqual(Option.none());
  images[0]!.dispatchEvent(new Event("error"));
  expect(await first).toEqual(Option.none());
  expect(cachedImageSize(url)).toEqual(Option.none());

  const retry = loadImageSize(url);
  expect(images).toHaveLength(2);
  expect(images[1]?.fetchPriority).toBe("auto");
  Object.defineProperties(images[1]!, {
    naturalWidth: { value: 800 },
    naturalHeight: { value: 400 },
  });
  images[1]!.dispatchEvent(new Event("load"));
  expect(await retry).toEqual(Option.some({ width: 800, height: 400 }));
  expect(cachedImageSize(url)).toEqual(Option.some({ width: 800, height: 400 }));
  preloadImage(radar);
  expect(images).toHaveLength(2);
});

const lineup = () => ({
  images: [{ mediaId: newId() }, { mediaId: newId() }] as const,
  videoMediaId: newId(),
});

function Selection({ lineups }: { lineups: ReturnType<typeof lineup>[] }) {
  usePreloadGrenadeLineupMedia(lineups);
  return null;
}

test("selecting a Landing Spot preloads every guide's images and video, prioritizing first images", () => {
  const images = trackImages();
  const fetch = vi.fn(async (_url: string) => new Response("video"));
  vi.stubGlobal("fetch", fetch);
  const root = createRoot(document.createElement("div"));
  const lineups = [lineup(), lineup(), lineup()];
  try {
    for (let render = 0; render < 2; render++) {
      flushSync(() => root.render(createElement(Selection, { lineups: [...lineups] })));
    }
    expect(Array.map(images, (image) => [image.src, image.fetchPriority])).toEqual([
      ...Array.map(lineups, ({ images }) => [mediaUrl(images[0].mediaId), "auto"]),
      ...Array.map(lineups, ({ images }) => [mediaUrl(images[1].mediaId), "low"]),
    ]);
    expect(Array.map(fetch.mock.calls, ([url]) => url)).toEqual(
      Array.map(lineups, ({ videoMediaId }) => mediaUrl(videoMediaId)),
    );
  } finally {
    for (const image of images) {
      image.dispatchEvent(new Event("load"));
    }
    root.unmount();
  }
});

test("leaving a page lets started videos finish and drops the waiting ones", async () => {
  const finish: (() => void)[] = [];
  const fetch = vi.fn(
    (_url: string) =>
      new Promise<Response>((resolve) => finish.push(() => resolve(new Response("video")))),
  );
  vi.stubGlobal("fetch", fetch);
  const requested = () => Array.map(fetch.mock.calls, ([url]) => url);
  const firstPage = Array.makeBy(7, newId);
  const nextPage = Array.makeBy(2, newId);
  const started = Array.map(Array.take(firstPage, 5), mediaUrl);

  const leaveFirstPage = preloadVideos(firstPage);
  await expect.poll(requested).toEqual(started);

  leaveFirstPage();
  preloadVideos(nextPage);
  for (const finishVideo of finish.splice(0)) {
    finishVideo();
  }

  await expect.poll(requested).toEqual([...started, ...Array.map(nextPage, mediaUrl)]);
  for (const finishVideo of finish) {
    finishVideo();
  }
});

test("save-data skips speculative images but permits visible media", async () => {
  const images = trackImages();
  vi.stubGlobal("navigator", { connection: { saveData: true } });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const root = createRoot(document.createElement("div"));
  const guide = lineup();
  flushSync(() => root.render(createElement(Selection, { lineups: [guide] })));
  root.unmount();
  expect(fetch).not.toHaveBeenCalled();
  const radar = guide.images[0].mediaId;
  expect(images).toHaveLength(0);
  const visible = loadImageSize(mediaUrl(radar));
  expect(images).toHaveLength(1);
  images[0]!.dispatchEvent(new Event("load"));
  await visible;
});
