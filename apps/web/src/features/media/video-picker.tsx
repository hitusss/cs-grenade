import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { FilmIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { mediaKindRules } from "@cs-grenade/contracts/media";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  acceptedVideos,
  convertToMp4,
  maxVideoHeight,
  videoConversionErrorMessage,
} from "./convert-to-mp4";
import { formatBytes } from "./format-bytes";
import { picked, usePreviewUrl, type MediaChoice } from "./media-choice";

/**
 * Picks an MP4 and converts it to H.264 and AAC right away, in the browser, showing how
 * far it got. `onConvertingChange` tells the form while it runs, so it can't save the
 * video being replaced.
 */
export function VideoPicker({
  label,
  value,
  invalid,
  onChange,
  onConvertingChange,
}: {
  label: string;
  value: MediaChoice | null;
  invalid: boolean;
  onChange: (video: MediaChoice | null) => void;
  onConvertingChange: (converting: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const conversion = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const converting = progress !== undefined;

  useEffect(() => () => conversion.current?.abort(), []);

  useEffect(() => {
    if (!converting) return;
    onConvertingChange(true);
    return () => onConvertingChange(false);
  }, [converting, onConvertingChange]);

  const pick = async (file: File) => {
    conversion.current?.abort();
    const controller = new AbortController();
    conversion.current = controller;
    setProgress(0);
    setError(undefined);
    const exit = await Effect.runPromiseExit(
      convertToMp4(file, (done) => {
        if (!controller.signal.aborted) setProgress(done);
      }),
      { signal: controller.signal },
    );
    if (controller.signal.aborted) return;
    conversion.current = null;
    setProgress(undefined);
    if (Exit.isSuccess(exit)) return onChange(picked(exit.value));
    const failure = Cause.findErrorOption(exit.cause);
    setError(
      Option.isSome(failure)
        ? videoConversionErrorMessage(failure.value)
        : "Could not convert this video. Try another file.",
    );
  };

  const cancel = () => {
    conversion.current?.abort();
    conversion.current = null;
    setProgress(undefined);
  };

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
            <LoaderCircleIcon className="size-5 animate-spin" />
            <span role="status">Converting… {Math.round(progress * 100)}%</span>
          </div>
        ) : value === null ? (
          <FilmIcon className="size-6 text-neutral-500" />
        ) : (
          <VideoPreview video={value} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept={acceptedVideos}
          aria-label={label}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file !== undefined) void pick(file);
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
            aria-invalid={invalid}
            onClick={() => input.current?.click()}
          >
            {value === null ? "Choose video" : "Replace video"}
          </Button>
        )}
        {value !== null && !converting && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
            Remove video
          </Button>
        )}
      </div>
      <span className="text-[0.625rem] text-muted-foreground">
        {value?._tag === "Picked"
          ? `MP4, ${formatBytes(value.bytes.byteLength)}`
          : `One MP4, up to ${formatBytes(mediaKindRules.grenadeLineupVideo.maxBytes)} once converted to H.264 and AAC, at most ${maxVideoHeight}p.`}
      </span>
      {error !== undefined && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function VideoPreview({ video }: { video: MediaChoice }) {
  const url = usePreviewUrl(video, "video/mp4");
  return url === undefined ? null : (
    <video src={url} controls playsInline preload="metadata" className="size-full bg-black" />
  );
}
