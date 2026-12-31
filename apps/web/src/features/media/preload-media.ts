import { Cache, Data, Duration, Effect, Exit, Fiber, Schema, Semaphore, pipe } from "effect";

import { mediaUrlOf, MediaId } from "@cs-grenade/contracts/media";

import { imagePriority, measureImage } from "./measure-image";

class VideoRequestFailed extends Schema.TaggedError<
  VideoRequestFailed,
  { readonly brand: unique symbol }
>()("VideoRequestFailed", { mediaId: MediaId, cause: Schema.Defect() }) {}

class VideoRequestRejected extends Data.TaggedError("VideoRequestRejected")<{
  readonly mediaId: MediaId;
  readonly status: number;
}> {}

class VideoBodyMissing extends Data.TaggedError("VideoBodyMissing")<{
  readonly mediaId: MediaId;
}> {}

class VideoStreamFailed extends Schema.TaggedError<
  VideoStreamFailed,
  { readonly brand: unique symbol }
>()("VideoStreamFailed", { mediaId: MediaId, cause: Schema.Defect() }) {}

const cacheOptions = {
  capacity: globalThis.Number.POSITIVE_INFINITY,
  timeToLive: (exit: Exit.Exit<unknown, unknown>) =>
    Exit.isSuccess(exit) ? Duration.infinity : Duration.zero,
};

const imageSizes = Effect.runSync(Cache.makeWith(measureImage, cacheOptions));

export const cachedImageSize = (url: string) => Effect.runSync(Cache.getSuccess(imageSizes, url));

export function loadImageSize(url: string, priority: "auto" | "low" = "auto") {
  return Cache.get(imageSizes, url).pipe(
    Effect.provideService(imagePriority, priority),
    Effect.asSome,
    Effect.catchTag("ImageLoadFailed", () => Effect.succeedNone),
    Effect.runPromise,
  );
}

export function preloadImage(mediaId: MediaId, priority: "auto" | "low" = "low") {
  void loadImageSize(mediaUrlOf(mediaId), priority);
}

const fetchVideo = Effect.fn("Media.preloadVideo")(function* (mediaId: MediaId) {
  const response = yield* Effect.tryPromise({
    try: (signal) => fetch(mediaUrlOf(mediaId), { priority: "low", signal }),
    catch: (cause) => new VideoRequestFailed({ mediaId, cause }),
  });
  if (!response.ok) {
    return yield* new VideoRequestRejected({ mediaId, status: response.status });
  }

  const body = response.body;
  if (body === null) {
    return yield* new VideoBodyMissing({ mediaId });
  }

  yield* Effect.tryPromise({
    try: (signal) => body.pipeTo(new WritableStream(), { signal }),
    catch: (cause) => new VideoStreamFailed({ mediaId, cause }),
  });
});

const videos = Effect.runSync(Cache.makeWith(fetchVideo, cacheOptions));

const videoSlots = Semaphore.makeUnsafe(5);

const preloadVideo = (mediaId: MediaId) =>
  pipe(
    Cache.get(videos, mediaId),
    Effect.catchTag(
      ["VideoRequestFailed", "VideoRequestRejected", "VideoBodyMissing", "VideoStreamFailed"],
      () => Effect.void,
    ),
    Effect.uninterruptible,
    Semaphore.withPermit(videoSlots),
  );

export function preloadVideos(mediaIds: ReadonlyArray<MediaId>): () => void {
  const downloads = pipe(
    mediaIds,
    Effect.forEach(preloadVideo, { concurrency: "unbounded", discard: true }),
    Effect.runFork,
  );

  return function cancelWaitingVideos() {
    Effect.runFork(Fiber.interrupt(downloads));
  };
}
