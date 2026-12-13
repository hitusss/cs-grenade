import { mediaUrl, type MediaId } from "@cs-grenade/contracts/media";

const preloadedImages = new Map<MediaId, HTMLImageElement>();

export function preloadImage(mediaId: MediaId, priority: "auto" | "low" = "low") {
  if (preloadedImages.has(mediaId)) return;
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = priority;
  image.src = mediaUrl(mediaId);
  preloadedImages.set(mediaId, image);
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
