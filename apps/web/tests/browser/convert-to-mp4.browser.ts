import { assert, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import {
  ALL_FORMATS,
  AudioBufferSource,
  BufferSource,
  BufferTarget,
  CanvasSource,
  Conversion,
  canEncodeVideo,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  type OutputFormat,
  type VideoCodec,
} from "mediabunny";
import { vi } from "vite-plus/test";

import {
  convertToMp4,
  UnsupportedVideo,
  VideoInitializationFailed,
  VideoReadFailed,
} from "@/features/media/convert-to-mp4";

const makeVideo = async (options: {
  width: number;
  height: number;
  codec: VideoCodec;
  format: OutputFormat;
}) => {
  const canvas = new OffscreenCanvas(options.width, options.height);
  const context = canvas.getContext("2d")!;
  const output = new Output({ format: options.format, target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: options.codec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: 10 });
  const audio = new AudioBufferSource({ codec: "opus", bitrate: QUALITY_HIGH });
  output.addAudioTrack(audio);
  await output.start();
  for (let frame = 0; frame < 10; frame++) {
    context.fillStyle = `hsl(${frame * 36} 80% 50%)`;
    context.fillRect(0, 0, options.width, options.height);
    await video.add(frame / 10, 1 / 10);
  }
  const sound = new AudioBuffer({ length: 48_000, numberOfChannels: 2, sampleRate: 48_000 });
  await audio.add(sound);
  await output.finalize();

  return new Blob([output.target.buffer!], { type: "video/mp4" });
};

const tracksOf = async (bytes: Uint8Array) => {
  const input = new Input({
    source: new BufferSource(new Uint8Array(bytes)),
    formats: ALL_FORMATS,
  });
  const format = await input.getFormat();
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();

  return {
    mimeType: format.mimeType,
    video: video && { codec: video.codec, height: await video.getDisplayHeight() },
    audio: audio && { codec: audio.codec },
  };
};

it.effect("a video read failure preserves its cause before conversion starts", () =>
  Effect.gen(function* () {
    const cause = new Error("File unavailable");
    const file = new Blob();
    vi.spyOn(file, "slice").mockReturnValue(file);
    vi.spyOn(file, "arrayBuffer").mockRejectedValueOnce(cause);
    const error = yield* Effect.flip(convertToMp4(file));
    assert.instanceOf(error, VideoReadFailed);
    assert.strictEqual(error.cause, cause);
  }),
);

const encodesH264 = await canEncodeVideo("avc");

it.effect.runIf(encodesH264)(
  "converts an MP4 to H.264 and AAC, no taller than 1080 pixels",
  () =>
    Effect.gen(function* () {
      const original = yield* Effect.promise(() =>
        makeVideo({
          width: 2560,
          height: 1440,
          codec: "vp9",
          format: new Mp4OutputFormat(),
        }),
      );
      const progress: number[] = [];
      const converted = yield* convertToMp4(original, (done) => progress.push(done));
      const tracks = yield* Effect.promise(() => tracksOf(converted));

      assert.include(tracks.mimeType, "video/mp4");
      assert.deepStrictEqual(tracks.video, { codec: "avc", height: 1080 });
      assert.deepStrictEqual(tracks.audio, { codec: "aac" });
      assert.deepStrictEqual(Array.last(progress), Option.some(1));
    }),
  30_000,
);

it.effect("refuses anything but an MP4, even another video format", () =>
  Effect.gen(function* () {
    const webm = yield* Effect.promise(() =>
      makeVideo({
        width: 64,
        height: 64,
        codec: "vp8",
        format: new WebMOutputFormat(),
      }),
    );
    const error = yield* Effect.flip(convertToMp4(webm));

    assert.instanceOf(error, UnsupportedVideo);

    const fake = new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3])]);
    const invalidHeader = yield* Effect.flip(convertToMp4(fake));

    assert.instanceOf(invalidHeader, UnsupportedVideo);
  }),
);

it.effect(
  "an unexpected initialization failure preserves the cause instead of blaming the file",
  () =>
    Effect.gen(function* () {
      const cause = new Error("Decoder unavailable");
      const init = vi.spyOn(Conversion, "init").mockRejectedValueOnce(cause);
      try {
        const file = new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3])]);
        const error = yield* Effect.flip(convertToMp4(file));

        assert.instanceOf(error, VideoInitializationFailed);
        assert.strictEqual(error.cause, cause);
      } finally {
        init.mockRestore();
      }
    }),
);

it.effect.runIf(encodesH264)("an H.264 video already small enough keeps its size", () =>
  Effect.gen(function* () {
    const original = yield* Effect.promise(() =>
      makeVideo({
        width: 320,
        height: 240,
        codec: "avc",
        format: new Mp4OutputFormat(),
      }),
    );
    const converted = yield* convertToMp4(original);
    const { video, audio } = yield* Effect.promise(() => tracksOf(converted));

    assert.deepStrictEqual(
      { video, audio },
      {
        video: { codec: "avc", height: 240 },
        audio: { codec: "aac" },
      },
    );
  }),
);
