import { afterEach, expect, test, vi } from "vite-plus/test";

import { MediaId, mediaUrl } from "@cs-grenade/contracts/media";

import { cachedImageSize, loadImageSize, preloadImage } from "@/features/media/preload-media";

const radar = MediaId.make("00000000-0000-4000-8000-000000000001");
const url = mediaUrl(radar);

afterEach(() => vi.unstubAllGlobals());

test("a Radar shares its preload, retries a failure and reuses the loaded dimensions", async () => {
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
  preloadImage(radar);
  const first = loadImageSize(url);
  expect(images).toHaveLength(1);
  expect(images[0]?.fetchPriority).toBe("low");
  expect(cachedImageSize(url)).toBeUndefined();
  images[0]!.dispatchEvent(new Event("error"));
  expect(await first).toBeUndefined();
  expect(cachedImageSize(url)).toBeUndefined();

  preloadImage(radar);
  expect(images).toHaveLength(2);
  const retry = loadImageSize(url);
  Object.defineProperties(images[1]!, {
    naturalWidth: { value: 800 },
    naturalHeight: { value: 400 },
  });
  images[1]!.dispatchEvent(new Event("load"));
  expect(await retry).toEqual({ width: 800, height: 400 });
  expect(cachedImageSize(url)).toEqual({ width: 800, height: 400 });
  preloadImage(radar);
  expect(images).toHaveLength(2);
});
