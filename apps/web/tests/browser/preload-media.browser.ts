import { Option } from "effect";
import { SecureRandom } from "effect/crypto";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { MediaId, mediaUrl } from "@cs-grenade/contracts/media";

import { cachedImageSize, loadImageSize, preloadImage } from "@/features/media/preload-media";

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
