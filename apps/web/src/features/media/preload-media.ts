import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { mediaUrl, type MediaId } from "@cs-grenade/contracts/media";

interface ImageSize {
  readonly width: number;
  readonly height: number;
}

class PreloadFailed extends Schema.TaggedError<PreloadFailed, { readonly brand: unique symbol }>()(
  "PreloadFailed",
  { cause: Schema.Defect() },
) {}

const imagePriority = Context.Reference<"auto" | "low">("@cs-grenade/web/media/imagePriority", {
  defaultValue: () => "auto",
});

const measureImage = Effect.fn("Media.measureImage")(function* (url: string) {
  const priority = yield* imagePriority;
  return yield* Effect.callback<ImageSize, PreloadFailed>((resume) => {
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = priority;
    image.onload = () =>
      resume(Effect.succeed({ width: image.naturalWidth, height: image.naturalHeight }));
    image.onerror = (cause) => resume(Effect.fail(new PreloadFailed({ cause })));
    image.src = url;
    return Effect.sync(() => image.removeAttribute("src"));
  });
});

const cacheOptions = {
  capacity: 512,
  timeToLive: (exit: Exit.Exit<unknown, PreloadFailed>) =>
    Exit.isSuccess(exit) ? Duration.infinity : Duration.zero,
};
const imageSizes = Effect.runSync(Cache.makeWith(measureImage, cacheOptions));

export const cachedImageSize = (url: string) =>
  Option.getOrUndefined(Effect.runSync(Cache.getSuccess(imageSizes, url)));

export function loadImageSize(url: string, priority: "auto" | "low" = "auto") {
  return Effect.runPromise(
    Cache.get(imageSizes, url).pipe(
      Effect.provideService(imagePriority, priority),
      Effect.option,
      Effect.map(Option.getOrUndefined),
    ),
  );
}

export function preloadImage(mediaId: MediaId, priority: "auto" | "low" = "low") {
  void loadImageSize(mediaUrl(mediaId), priority);
}

const fetchVideo = Effect.fn("Media.preloadVideo")(function* (mediaId: MediaId) {
  yield* Effect.tryPromise({
    try: async (signal) => {
      const response = await fetch(mediaUrl(mediaId), { priority: "low", signal });
      if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status}`);
      await response.body.pipeTo(new WritableStream(), { signal });
    },
    catch: (cause) => new PreloadFailed({ cause }),
  });
});
const videos = Effect.runSync(Cache.makeWith(fetchVideo, cacheOptions));

export function preloadVideo(mediaId: MediaId) {
  Effect.runFork(Cache.get(videos, mediaId).pipe(Effect.ignore));
}

export const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
