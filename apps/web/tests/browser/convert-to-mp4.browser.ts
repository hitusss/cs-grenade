import type { OutputFormat, VideoCodec } from "mediabunny";

import { assert, it } from "@effect/vitest";
import { Array, Effect, Option } from "effect";
import {
  ALL_FORMATS,
  AudioBufferSource,
  BufferSource,
  BufferTarget,
  canEncodeVideo,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
} from "mediabunny";

import { convertToMp4 } from "@/features/media/convert-to-mp4";

const makeVideo = async (options: {
  readonly width: number;
  readonly height: number;
  readonly codec: VideoCodec;
  readonly format: OutputFormat;
}) => {
  const canvas = new OffscreenCanvas(options.width, options.height);
  const context = canvas.getContext("2d")!;
  const output = new Output({ format: options.format, target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: options.codec, quality: new Quality("high") });
  output.addVideoTrack(video, { frameRate: 10 });
  const audio = new AudioBufferSource({ codec: "opus", quality: new Quality("high") });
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
    video: video && { codec: await video.getCodec(), height: await video.getDisplayHeight() },
    audio: audio && { codec: await audio.getCodec() },
  };
};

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
      assert.deepEqual(tracks.video, { codec: "avc", height: 1080 });
      assert.deepEqual(tracks.audio, { codec: "aac" });
      assert.deepEqual(Array.last(progress), Option.some(1));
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

    assert.strictEqual(error.reason._tag, "UnsupportedVideo");

    const fake = new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3])]);
    const invalidHeader = yield* Effect.flip(convertToMp4(fake));

    assert.strictEqual(invalidHeader.reason._tag, "UnsupportedVideo");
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

    assert.deepEqual(
      { video, audio },
      {
        video: { codec: "avc", height: 240 },
        audio: { codec: "aac" },
      },
    );
  }),
);
