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

export const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
