import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { VideoEncoding, videoEncodingOf } from "@/features/media/video-encoding";

test.each([
  { height: 720, frameRate: 30, bitrate: 2_000_000 },
  { height: 720, frameRate: 60, bitrate: 3_000_000 },
  { height: 1080, frameRate: 30, bitrate: 3_000_000 },
  { height: 1080, frameRate: 60, bitrate: 5_000_000 },
])(
  "limits height $height at $frameRate fps to $bitrate bits per second",
  ({ height, frameRate, bitrate }) => {
    const source = { height, frameRate, bitrate, isH264: true };

    expect(videoEncodingOf(source)).toEqual(VideoEncoding.Copy());
    expect(videoEncodingOf({ ...source, bitrate: bitrate + 1 })).toEqual(
      VideoEncoding.Convert({
        bitrate,
        frameRate,
        height: Option.none(),
      }),
    );
  },
);

test("resizing a low bitrate clip keeps its bitrate target and caps its frame rate", () => {
  const source = { height: 1440, frameRate: 120, bitrate: 1_200_000, isH264: true };

  expect(videoEncodingOf(source)).toEqual(
    VideoEncoding.Convert({
      height: Option.some(1080),
      frameRate: 60,
      bitrate: source.bitrate,
    }),
  );
});

test("a non-H.264 clip below the limits keeps its frame rate and original bitrate target", () => {
  const source = { height: 480, frameRate: 24, bitrate: 900_000, isH264: false };

  expect(videoEncodingOf(source)).toEqual(
    VideoEncoding.Convert({
      bitrate: source.bitrate,
      frameRate: source.frameRate,
      height: Option.none(),
    }),
  );
});
