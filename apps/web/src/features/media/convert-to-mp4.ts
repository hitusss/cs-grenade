import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { mediaKindRules, videoTypeOf } from "@cs-grenade/contracts/media";

import { formatBytes } from "./format-bytes";

export class UnsupportedVideo extends Schema.TaggedError<
  UnsupportedVideo,
  { readonly brand: unique symbol }
>()("UnsupportedVideo", {}) {}

export class VideoTooLarge extends Schema.TaggedError<
  VideoTooLarge,
  { readonly brand: unique symbol }
>()("VideoTooLarge", { maxBytes: Schema.Finite }) {}

/** The browser can't encode H.264 or AAC, which only matters when the video isn't already. */
export class VideoEncodingUnavailable extends Schema.TaggedError<
  VideoEncodingUnavailable,
  { readonly brand: unique symbol }
>()("VideoEncodingUnavailable", {}) {}

export class VideoConversionFailed extends Schema.TaggedError<
  VideoConversionFailed,
  { readonly brand: unique symbol }
>()("VideoConversionFailed", { cause: Schema.Defect() }) {}

export type VideoConversionError =
  | UnsupportedVideo
  | VideoTooLarge
  | VideoEncodingUnavailable
  | VideoConversionFailed;

/** Accepted video formats, for a file input's `accept`. */
export const acceptedVideos = "video/mp4";

/** Videos taller than this are scaled down; Grenade Lineups are watched in a dialog. */
export const maxVideoHeight = 1080;

const tryConversion = <A>(run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new VideoConversionFailed({ cause }) });

type Mediabunny = typeof import("mediabunny");

let loading: Promise<Mediabunny> | undefined;

/**
 * Loads Mediabunny, with an AAC encoder for browsers whose WebCodecs lack one, such as
 * Firefox. Only once, however many videos are converted.
 */
const loadMediabunny = () => {
  loading ??= (async () => {
    const mediabunny = await import("mediabunny");
    if (!(await mediabunny.canEncodeAudio("aac"))) {
      const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
      registerAacEncoder();
    }
    return mediabunny;
  })().catch((cause: unknown) => {
    loading = undefined;
    throw cause;
  });
  return loading;
};

const convertInput = Effect.fnUntraced(function* (
  mediabunny: Mediabunny,
  input: InstanceType<Mediabunny["Input"]>,
  onProgress: ((progress: number) => void) | undefined,
) {
  const output = new mediabunny.Output({
    format: new mediabunny.Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new mediabunny.BufferTarget(),
  });
  const conversion = yield* tryConversion(() =>
    mediabunny.Conversion.init({
      input,
      output,
      tracks: "primary",
      video: async (track) => {
        const height = await track.getDisplayHeight();
        return { codec: "avc", ...(height > maxVideoHeight ? { height: maxVideoHeight } : {}) };
      },
      audio: { codec: "aac" },
      tags: {},
      showWarnings: false,
    }),
  ).pipe(
    // A file that only claims to be an MP4 can't be read.
    Effect.catchTag("VideoConversionFailed", () => Effect.fail(new UnsupportedVideo())),
  );
  const video = conversion.utilizedTracks.some((track) => track.isVideoTrack());
  if (!video) {
    const unencodable = conversion.discardedTracks.some(
      (discarded) => discarded.reason === "no_encodable_target_codec",
    );
    return yield* unencodable ? new VideoEncodingUnavailable() : new UnsupportedVideo();
  }
  if (!conversion.isValid) return yield* new VideoEncodingUnavailable();
  if (onProgress !== undefined) conversion.onProgress = onProgress;
  yield* tryConversion((signal) => {
    signal.addEventListener("abort", () => void conversion.cancel(), { once: true });
    return conversion.execute();
  });
  const buffer = output.target.buffer;
  if (buffer === null) {
    return yield* new VideoConversionFailed({ cause: new Error("The conversion wrote nothing") });
  }
  const { maxBytes } = mediaKindRules.grenadeLineupVideo;
  if (buffer.byteLength > maxBytes) return yield* new VideoTooLarge({ maxBytes });
  return new Uint8Array(buffer);
});

/**
 * Converts an MP4 to MP4 with H.264 video and AAC audio, if it has audio, so every stored
 * video plays everywhere and carries no metadata from the original. Video already in
 * those codecs, and no taller than `maxVideoHeight`, is copied rather than re-encoded.
 * The moov box goes first, so playing can start before the whole file has loaded.
 */
export const convertToMp4 = Effect.fn("convertToMp4")(function* (
  file: Blob,
  onProgress?: (progress: number) => void,
) {
  const head = new Uint8Array(yield* tryConversion(() => file.slice(0, 16).arrayBuffer()));
  if (Option.isNone(videoTypeOf(head))) return yield* new UnsupportedVideo();
  const mediabunny = yield* tryConversion(loadMediabunny);
  return yield* Effect.acquireUseRelease(
    Effect.sync(
      () =>
        new mediabunny.Input({
          source: new mediabunny.BlobSource(file),
          formats: [mediabunny.MP4],
        }),
    ),
    (input) => convertInput(mediabunny, input, onProgress),
    (input) => Effect.sync(() => input.dispose()),
  );
});

export const videoConversionErrorMessage = (error: VideoConversionError): string => {
  switch (error._tag) {
    case "UnsupportedVideo":
      return "Choose an MP4 video.";
    case "VideoTooLarge":
      return `This video is larger than ${formatBytes(error.maxBytes)} after conversion. Trim or shorten it.`;
    case "VideoEncodingUnavailable":
      return "This browser can't convert the video to H.264. Try another browser, such as Chrome.";
    case "VideoConversionFailed":
      return "Could not convert this video. Try another file.";
  }
};
