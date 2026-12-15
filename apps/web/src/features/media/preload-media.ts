import { mediaUrl, type MediaId } from "@cs-grenade/contracts/media";

interface ImageSize {
  readonly width: number;
  readonly height: number;
}

const maxCachedSizes = 512;
const imageSizes = new Map<string, ImageSize>();
const pendingImages = new Map<string, Promise<ImageSize | undefined>>();

export const cachedImageSize = (url: string) => imageSizes.get(url);

export function loadImageSize(url: string, priority: "auto" | "low" = "auto") {
  const cached = cachedImageSize(url);
  if (cached !== undefined) return Promise.resolve(cached);
  const pending = pendingImages.get(url);
  if (pending !== undefined) return pending;

  const request = new Promise<ImageSize | undefined>((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = priority;
    image.onload = () => {
      const size = { width: image.naturalWidth, height: image.naturalHeight };
      if (imageSizes.size >= maxCachedSizes) {
        const oldest = imageSizes.keys().next();
        if (!oldest.done) imageSizes.delete(oldest.value);
      }
      imageSizes.set(url, size);
      resolve(size);
    };
    image.onerror = () => resolve(undefined);
    image.src = url;
  }).finally(() => pendingImages.delete(url));
  pendingImages.set(url, request);
  return request;
}

export function preloadImage(mediaId: MediaId, priority: "auto" | "low" = "low") {
  void loadImageSize(mediaUrl(mediaId), priority);
}

const preloadedVideos = new Set<MediaId>();

export function preloadVideo(mediaId: MediaId) {
  if (preloadedVideos.has(mediaId)) return;
  preloadedVideos.add(mediaId);
  fetch(mediaUrl(mediaId), { priority: "low" })
    .then((response) => {
      if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status}`);
      return response.body.pipeTo(new WritableStream());
    })
    .catch(() => preloadedVideos.delete(mediaId));
}

export const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
