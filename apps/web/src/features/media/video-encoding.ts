import { Data, Option } from "effect";

const maxHeight = 1080;
const maxFrameRate = 60;

interface VideoSource {
  readonly height: number;
  readonly frameRate: number;
  readonly bitrate: number;
  readonly isH264: boolean;
}

const maxBitrateOf = ({ height, frameRate }: VideoSource) => {
  if (height <= 720) {
    return frameRate <= 30 ? 2_000_000 : 3_000_000;
  } else {
    return frameRate <= 30 ? 3_000_000 : 5_000_000;
  }
};

export type VideoEncoding = Data.TaggedEnum<{
  Copy: {};
  Convert: {
    readonly bitrate: number;
    readonly frameRate: number;
    readonly height: Option.Option<number>;
  };
}>;
export const VideoEncoding = Data.taggedEnum<VideoEncoding>();

export const videoEncodingOf = (source: VideoSource): VideoEncoding => {
  const maxBitrate = maxBitrateOf(source);
  const resize = source.height > maxHeight;
  const reduceFrameRate = source.frameRate > maxFrameRate;
  if (source.isH264 && !resize && !reduceFrameRate && source.bitrate <= maxBitrate) {
    return VideoEncoding.Copy();
  }

  return VideoEncoding.Convert({
    bitrate: Math.max(1, Math.round(Math.min(source.bitrate, maxBitrate))),
    frameRate: Math.min(source.frameRate, maxFrameRate),
    height: resize ? Option.some(maxHeight) : Option.none(),
  });
};
