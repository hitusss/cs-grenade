import type { Input } from "mediabunny";

import { Array, Duration, Effect, Exit, Option, Schema } from "effect";

import { mediaKindRules } from "@cs-grenade/contracts/media";
import { videoTypeOf } from "@cs-grenade/contracts/media-type";

import { observeConversion } from "./conversion-telemetry";
import { VideoEncoding, videoEncodingOf } from "./video-encoding";

export class UnsupportedVideo extends Schema.TaggedError<
  UnsupportedVideo,
  { readonly brand: unique symbol }
>()("UnsupportedVideo", {}) {}

export class VideoTooLarge extends Schema.TaggedError<
  VideoTooLarge,
  { readonly brand: unique symbol }
>()("VideoTooLarge", { maxBytes: Schema.Finite }) {}

export class VideoEncodingUnavailable extends Schema.TaggedError<
  VideoEncodingUnavailable,
  { readonly brand: unique symbol }
>()("VideoEncodingUnavailable", {}) {}

export class VideoConversionFailed extends Schema.TaggedError<
  VideoConversionFailed,
  { readonly brand: unique symbol }
>()("VideoConversionFailed", { cause: Schema.Defect() }) {}

export class VideoReadFailed extends Schema.TaggedError<
  VideoReadFailed,
  { readonly brand: unique symbol }
>()("VideoReadFailed", { cause: Schema.Defect() }) {}

export class VideoConverterUnavailable extends Schema.TaggedError<
  VideoConverterUnavailable,
  { readonly brand: unique symbol }
>()("VideoConverterUnavailable", { cause: Schema.Defect() }) {}

export class VideoInitializationFailed extends Schema.TaggedError<
  VideoInitializationFailed,
  { readonly brand: unique symbol }
>()("VideoInitializationFailed", { cause: Schema.Defect() }) {}

class VideoTrackUnavailable extends Schema.TaggedError<
  VideoTrackUnavailable,
  { readonly brand: unique symbol }
>()("VideoTrackUnavailable", {}) {}

export class VideoOutputMissing extends Schema.TaggedError<
  VideoOutputMissing,
  { readonly brand: unique symbol }
>()("VideoOutputMissing", {}) {}

export const acceptedVideos = "video/mp4";

const audioBitrate = 128_000;

type Mediabunny = typeof import("mediabunny");

const loadMediabunny = Effect.runSync(
  Effect.cachedWithTTL(
    Effect.tryPromise({
      try: async () => {
        const mediabunny = await import("mediabunny");
        if (!(await mediabunny.canEncodeAudio("aac"))) {
          const { registerAacEncoder } = await import("@mediabunny/aac-encoder");
          registerAacEncoder();
        }

        return mediabunny;
      },
      catch: (cause) => new VideoConverterUnavailable({ cause }),
    }),
    (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero),
  ),
);

const convertInput = Effect.fnUntraced(function* (
  mediabunny: Mediabunny,
  {
    input,
    onProgress,
  }: { readonly input: Input; readonly onProgress: ((progress: number) => void) | undefined },
) {
  const output = new mediabunny.Output({
    format: new mediabunny.Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new mediabunny.BufferTarget(),
  });
  const conversion = yield* Effect.tryPromise({
    try: () =>
      mediabunny.Conversion.init({
        input,
        output,
        tracks: "primary",
        video: async (track) => {
          const height = await track.getDisplayHeight();
          const codec = await track.getCodec();
          const stats = await track.computePacketStats();
          const encoding = videoEncodingOf({
            height,
            isH264: codec === "avc",
            frameRate: stats.averagePacketRate,
            bitrate: stats.averageBitrate,
          });

          return VideoEncoding.$match(encoding, {
            Copy: () => ({ codec: "avc" }) as const,
            Convert: ({ height, frameRate, bitrate }) =>
              ({
                codec: "avc",
                ...(Option.isSome(height) ? { height: height.value } : {}),
                frameRate,
                quality: new mediabunny.Quality({ bitrate }),
              }) as const,
          });
        },
        audio: async (track) => {
          if ((await track.getCodec()) === "aac") {
            const stats = await track.computePacketStats();
            if (stats.averageBitrate <= audioBitrate) {
              return { codec: "aac" };
            }
          }

          return { codec: "aac", quality: new mediabunny.Quality({ bitrate: audioBitrate }) };
        },
        tags: {},
        showWarnings: false,
      }),
    catch: (cause) =>
      cause instanceof mediabunny.UnsupportedInputFormatError
        ? new UnsupportedVideo()
        : new VideoInitializationFailed({ cause }),
  });
  const video = Array.some(conversion.utilizedTracks, (track) => track.isVideoTrack());
  if (!video || !conversion.isValid) {
    const unencodable = Array.some(
      conversion.discardedTracks,
      ({ track, reason }) => track.isVideoTrack() && reason === "no_encodable_target_codec",
    );
    return yield* unencodable ? new VideoEncodingUnavailable() : new VideoTrackUnavailable();
  }

  if (onProgress !== undefined) {
    conversion.onProgress = onProgress;
  }

  yield* Effect.tryPromise({
    try: (signal) => {
      signal.addEventListener("abort", () => void conversion.cancel(), { once: true });
      return conversion.execute();
    },
    catch: (cause) => new VideoConversionFailed({ cause }),
  });

  const buffer = output.target.buffer;
  if (buffer === null) {
    return yield* new VideoOutputMissing();
  }

  const { maxBytes } = mediaKindRules.grenadeLineupVideo;
  if (buffer.byteLength > maxBytes) {
    return yield* new VideoTooLarge({ maxBytes });
  }

  return new Uint8Array(buffer);
});

export const convertToMp4 = Effect.fn("Media.convertToMp4")(function* (
  file: Blob,
  onProgress?: (progress: number) => void,
) {
  const header = yield* Effect.tryPromise({
    try: () => file.slice(0, 16).arrayBuffer(),
    catch: (cause) => new VideoReadFailed({ cause }),
  });
  if (Option.isNone(videoTypeOf(new Uint8Array(header)))) {
    return yield* new UnsupportedVideo();
  }

  const mediabunny = yield* loadMediabunny;

  return yield* Effect.acquireUseRelease(
    Effect.sync(
      () =>
        new mediabunny.Input({
          source: new mediabunny.BlobSource(file),
          formats: [mediabunny.MP4],
        }),
    ),
    (input) => convertInput(mediabunny, { input, onProgress }),
    (input) => Effect.sync(() => input.dispose()),
  );
}, observeConversion("mp4"));

export const VideoConversionError = Schema.Union([
  UnsupportedVideo,
  VideoTooLarge,
  VideoEncodingUnavailable,
  VideoConversionFailed,
  VideoReadFailed,
  VideoConverterUnavailable,
  VideoInitializationFailed,
  VideoTrackUnavailable,
  VideoOutputMissing,
]);
export type VideoConversionError = typeof VideoConversionError.Type;
