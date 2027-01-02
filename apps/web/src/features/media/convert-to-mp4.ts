import type { Input } from "mediabunny";

import { Array, Duration, Effect, Exit, Option, Schema } from "effect";

import { mediaKindRules } from "@cs-grenade/contracts/media";
import { videoTypeOf } from "@cs-grenade/contracts/media-type";

import { observeConversion } from "./conversion-telemetry";
import { VideoEncoding, videoEncodingOf } from "./video-encoding";

export const VideoConversionFailure = Schema.TaggedUnion({
  UnsupportedVideo: {},
  VideoTooLarge: { maxBytes: Schema.Finite },
  VideoEncodingUnavailable: {},
  VideoConversionFailed: { cause: Schema.Defect() },
  VideoReadFailed: { cause: Schema.Defect() },
  VideoConverterUnavailable: { cause: Schema.Defect() },
  VideoInitializationFailed: { cause: Schema.Defect() },
  VideoTrackUnavailable: {},
  VideoOutputMissing: {},
});

export class VideoConversionError extends Schema.TaggedError<
  VideoConversionError,
  { readonly brand: unique symbol }
>()("VideoConversionError", { reason: VideoConversionFailure }) {}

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
      catch: (cause) =>
        new VideoConversionError({
          reason: VideoConversionFailure.cases.VideoConverterUnavailable.make({ cause }),
        }),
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
        ? new VideoConversionError({
            reason: VideoConversionFailure.cases.UnsupportedVideo.make({}),
          })
        : new VideoConversionError({
            reason: VideoConversionFailure.cases.VideoInitializationFailed.make({ cause }),
          }),
  });
  const video = Array.some(conversion.utilizedTracks, (track) => track.isVideoTrack());
  if (!video || !conversion.isValid) {
    const unencodable = Array.some(
      conversion.discardedTracks,
      ({ track, reason }) => track.isVideoTrack() && reason === "no_encodable_target_codec",
    );

    return yield* unencodable
      ? new VideoConversionError({
          reason: VideoConversionFailure.cases.VideoEncodingUnavailable.make({}),
        })
      : new VideoConversionError({
          reason: VideoConversionFailure.cases.VideoTrackUnavailable.make({}),
        });
  }

  if (onProgress !== undefined) {
    conversion.onProgress = onProgress;
  }

  yield* Effect.tryPromise({
    try: (signal) => {
      signal.addEventListener("abort", () => void conversion.cancel(), { once: true });

      return conversion.execute();
    },
    catch: (cause) =>
      new VideoConversionError({
        reason: VideoConversionFailure.cases.VideoConversionFailed.make({ cause }),
      }),
  });

  const buffer = output.target.buffer;
  if (buffer === null) {
    return yield* new VideoConversionError({
      reason: VideoConversionFailure.cases.VideoOutputMissing.make({}),
    });
  }

  const { maxBytes } = mediaKindRules.grenadeLineupVideo;
  if (buffer.byteLength > maxBytes) {
    return yield* new VideoConversionError({
      reason: VideoConversionFailure.cases.VideoTooLarge.make({ maxBytes }),
    });
  }

  return new Uint8Array(buffer);
});

export const convertToMp4 = Effect.fn("Media.convertVideo")(function* (
  file: Blob,
  onProgress?: (progress: number) => void,
) {
  const header = yield* Effect.tryPromise({
    try: () => file.slice(0, 16).arrayBuffer(),
    catch: (cause) =>
      new VideoConversionError({
        reason: VideoConversionFailure.cases.VideoReadFailed.make({ cause }),
      }),
  });
  if (Option.isNone(videoTypeOf(new Uint8Array(header)))) {
    return yield* new VideoConversionError({
      reason: VideoConversionFailure.cases.UnsupportedVideo.make({}),
    });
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
