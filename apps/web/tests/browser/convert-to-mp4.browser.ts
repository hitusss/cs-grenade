import * as Effect from "effect/Effect";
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
import { expect, test, vi } from "vite-plus/test";

import { convertToMp4 } from "@/features/media/convert-to-mp4";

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

const convert = (file: Blob) => Effect.runPromise(convertToMp4(file));

const encodesH264 = await canEncodeVideo("avc");

test.runIf(encodesH264)(
  "converts an MP4 to H.264 and AAC, no taller than 1080 pixels",
  async () => {
    const original = await makeVideo({
      width: 2560,
      height: 1440,
      codec: "vp9",
      format: new Mp4OutputFormat(),
    });
    const progress: Array<number> = [];
    const converted = await Effect.runPromise(
      convertToMp4(original, (done) => progress.push(done)),
    );
    expect(await tracksOf(converted)).toEqual({
      mimeType: expect.stringContaining("video/mp4"),
      video: { codec: "avc", height: 1080 },
      audio: { codec: "aac" },
    });
    expect(progress.at(-1)).toBe(1);
  },
  30_000,
);

test("refuses anything but an MP4, even another video format", async () => {
  const webm = await makeVideo({
    width: 64,
    height: 64,
    codec: "vp8",
    format: new WebMOutputFormat(),
  });
  const error = await Effect.runPromise(Effect.flip(convertToMp4(webm)));
  expect(error._tag).toBe("UnsupportedVideo");

  const fake = new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3])]);
  expect((await Effect.runPromise(Effect.flip(convertToMp4(fake))))._tag).toBe("UnsupportedVideo");
});

test("an unexpected initialization failure preserves the cause instead of blaming the file", async () => {
  const cause = new Error("Decoder unavailable");
  const init = vi.spyOn(Conversion, "init").mockRejectedValueOnce(cause);
  try {
    const file = new Blob([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 1, 2, 3])]);
    const error = await Effect.runPromise(Effect.flip(convertToMp4(file)));
    expect(error._tag).toBe("VideoConversionFailed");
    expect(error.cause).toBe(cause);
  } finally {
    init.mockRestore();
  }
});

test.runIf(encodesH264)("an H.264 video already small enough keeps its size", async () => {
  const original = await makeVideo({
    width: 320,
    height: 240,
    codec: "avc",
    format: new Mp4OutputFormat(),
  });
  const converted = await convert(original);
  expect(await tracksOf(converted)).toMatchObject({
    video: { codec: "avc", height: 240 },
    audio: { codec: "aac" },
  });
});
