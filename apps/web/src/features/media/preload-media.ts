import { Cache, Duration, Effect, Exit, Fiber, pipe, Schema, Semaphore } from "effect";

import { MediaId, mediaUrlOf } from "@cs-grenade/contracts/media";

import { imagePriority, measureImage } from "./measure-image";

class VideoPreloadFailed extends Schema.TaggedError<
  VideoPreloadFailed,
  { readonly brand: unique symbol }
>()("VideoPreloadFailed", { mediaId: MediaId, cause: Schema.optionalKey(Schema.Defect()) }) {}

const cacheOptions = {
  capacity: globalThis.Number.POSITIVE_INFINITY,
  timeToLive: (exit: Exit.Exit<unknown, unknown>) =>
    Exit.isSuccess(exit) ? Duration.infinity : Duration.zero,
};

const imageSizes = Effect.runSync(Cache.makeWith(measureImage, cacheOptions));

export const cachedImageSize = (url: string) => Effect.runSync(Cache.getSuccess(imageSizes, url));

export const loadImageSize = (url: string, priority: "auto" | "low" = "auto") => {
  return Cache.get(imageSizes, url).pipe(
    Effect.provideService(imagePriority, priority),
    Effect.asSome,
    Effect.catchTag("ImageLoadFailed", () => Effect.succeedNone),
    Effect.runPromise,
  );
};

export const preloadImage = (mediaId: MediaId, priority: "auto" | "low" = "low") => {
  void loadImageSize(mediaUrlOf(mediaId), priority);
};

const fetchVideo = Effect.fn("Media.preloadVideo")(function* (mediaId: MediaId) {
  const response = yield* Effect.tryPromise({
    try: (signal) => fetch(mediaUrlOf(mediaId), { priority: "low", signal }),
    catch: (cause) => new VideoPreloadFailed({ mediaId, cause }),
  });
  const { ok, body } = response;
  if (!ok || body === null) {
    return yield* new VideoPreloadFailed({ mediaId });
  }

  yield* Effect.tryPromise({
    try: (signal) => body.pipeTo(new WritableStream(), { signal }),
    catch: (cause) => new VideoPreloadFailed({ mediaId, cause }),
  });
});

const videos = Effect.runSync(Cache.makeWith(fetchVideo, cacheOptions));

const videoSlots = Semaphore.makeUnsafe(5);

const preloadVideo = (mediaId: MediaId) =>
  pipe(
    Cache.get(videos, mediaId),
    Effect.catchTag("VideoPreloadFailed", () => Effect.void),
    Effect.uninterruptible,
    Semaphore.withPermit(videoSlots),
  );

export const preloadVideos = (mediaIds: ReadonlyArray<MediaId>): (() => void) => {
  const downloads = pipe(
    mediaIds,
    Effect.forEach(preloadVideo, { concurrency: "unbounded", discard: true }),
    Effect.runFork,
  );

  return function cancelWaitingVideos() {
    Effect.runFork(Fiber.interrupt(downloads));
  };
};
