import type { VideoTooLarge } from "./convert-to-mp4";

import { Match, Option } from "effect";
import { FilmIcon, LoaderCircleIcon } from "lucide-react";
import { useRef } from "react";

import { formatBytes } from "@cs-grenade/utils";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { acceptedVideos, convertToMp4, VideoConversionError } from "./convert-to-mp4";
import { MediaChoice } from "./media-choice";
import { mediaConversion, useMediaConversion } from "./use-media-conversion";
import { usePreviewUrl } from "./use-preview-url";

const phases = mediaConversion(VideoConversionError);

const videoConversionMessage = (error: VideoConversionError) =>
  Match.valueTags(error, {
    VideoReadFailed: () => "Could not read the video file. Select the file again.",
    VideoConverterUnavailable: () =>
      "Could not load the MP4 converter. Check your connection and try again.",
    VideoInitializationFailed: () =>
      "Could not prepare the video for conversion. Try another MP4 file.",
    VideoTrackUnavailable: () =>
      "The MP4 converter could not use the video track. Choose an MP4 with a playable video track.",
    VideoOutputMissing: () => "The MP4 converter produced no video file. Try another video.",
    UnsupportedVideo: () => "This video format isn't supported. Choose an MP4 video.",
    VideoTooLarge: ({ maxBytes }: VideoTooLarge) =>
      `This video is larger than ${formatBytes(maxBytes)} after conversion. Trim or shorten it.`,
    VideoEncodingUnavailable: () =>
      "This browser can't convert this video. Try another browser, such as Chrome.",
    VideoConversionFailed: () =>
      "The MP4 converter could not finish encoding the video. Try another file.",
  });

export function VideoPicker({
  label,
  value: videoChoice,
  invalid,
  onChange,
  onConvertingChange,
}: {
  label: string;
  value: Option.Option<MediaChoice>;
  invalid: boolean;
  onChange: (videoChoice: Option.Option<MediaChoice>) => void;
  onConvertingChange: (converting: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { conversion, pick, cancel } = useMediaConversion({
    phases,
    convert: convertToMp4,
    onChange,
    onConvertingChange,
  });

  const converting = phases.guards.Converting(conversion);
  const failureMessage = phases.match(conversion, {
    Idle: () => Option.none<string>(),
    Converting: () => Option.none<string>(),
    Failed: ({ error }) => Option.some(videoConversionMessage(error)),
    Interrupted: () => Option.some("Video conversion stopped unexpectedly. Try another file."),
  });
  const preview = Option.match(videoChoice, {
    onNone: () => <FilmIcon className="size-6 text-neutral-500" />,
    onSome: (video) => <VideoPreview video={video} />,
  });
  const action = Option.isNone(videoChoice) ? "Choose video" : "Replace video";
  const pickedVideo = Option.filter(videoChoice, MediaChoice.guards.Picked);

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "grid aspect-video max-w-md place-items-center overflow-hidden rounded-md border border-border bg-neutral-900",
          invalid && "border-destructive",
        )}
      >
        {converting ? (
          <div className="flex flex-col items-center gap-2 text-xs text-neutral-300">
            <LoaderCircleIcon className="size-5 motion-safe:animate-spin" />
            <span role="status">Converting… {Math.round(conversion.progress * 100)}%</span>
          </div>
        ) : (
          preview
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept={acceptedVideos}
          aria-label={label}
          aria-invalid={invalid}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file !== undefined) {
              void pick(file);
            }
          }}
        />
        {converting ? (
          <Button type="button" variant="outline" size="sm" onClick={cancel}>
            Stop converting
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(
              invalid &&
                "border-destructive ring-2 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
            )}
            onClick={() => input.current?.click()}
          >
            {action}
          </Button>
        )}
        {Option.isSome(videoChoice) && !converting && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(Option.none())}>
            Remove video
          </Button>
        )}
      </div>
      <span className="text-[0.625rem] text-muted-foreground">
        {Option.isSome(pickedVideo)
          ? formatBytes(pickedVideo.value.bytes.byteLength)
          : "MP4 video."}
      </span>
      {Option.isSome(failureMessage) && <FieldError>{failureMessage.value}</FieldError>}
    </div>
  );
}

function VideoPreview({ video }: { video: MediaChoice }) {
  const url = usePreviewUrl(video, "video/mp4");

  return Option.isNone(url) ? null : (
    <video src={url.value} controls playsInline preload="metadata" className="size-full bg-black" />
  );
}
