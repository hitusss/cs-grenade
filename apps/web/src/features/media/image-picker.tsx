import type { ImageChoice } from "./image-choice";

import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { ImageIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { mediaKindRules, mediaUrl, type MediaKind } from "@cs-grenade/contracts/media";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  acceptedImages,
  conversionErrorMessage,
  convertToWebp,
  formatBytes,
} from "./convert-to-webp";

/**
 * Picks a JPEG, PNG or WebP and converts it to WebP right away, so the preview shows
 * what will be uploaded and size problems show before saving. `onConvertingChange`
 * tells the form while a conversion runs, so it can't save the image being replaced.
 */
export function ImagePicker({
  kind,
  label,
  value,
  invalid,
  onChange,
  onBlur,
  onConvertingChange,
  className,
}: {
  kind: MediaKind;
  label: string;
  value: ImageChoice | null;
  invalid: boolean;
  onChange: (image: ImageChoice) => void;
  onBlur: () => void;
  onConvertingChange: (converting: boolean) => void;
  className?: string;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const conversion = useRef<AbortController | null>(null);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState<string>();

  // A conversion still running when the picker goes away, with its Radar or its form,
  // is stopped and its result dropped, so it can't land on another field.
  useEffect(() => () => conversion.current?.abort(), []);

  useEffect(() => {
    if (!converting) return;
    onConvertingChange(true);
    return () => onConvertingChange(false);
  }, [converting, onConvertingChange]);

  const pick = async (file: File) => {
    const controller = new AbortController();
    conversion.current = controller;
    setConverting(true);
    setError(undefined);
    const exit = await Effect.runPromiseExit(convertToWebp(file, kind), {
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    conversion.current = null;
    setConverting(false);
    if (Exit.isFailure(exit)) {
      const failure = Cause.findErrorOption(exit.cause);
      setError(
        Option.isSome(failure)
          ? conversionErrorMessage(failure.value)
          : "Could not read this image. Try another file.",
      );
      return;
    }
    onChange({ _tag: "Picked", bytes: exit.value });
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "grid shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-neutral-800 dark:bg-neutral-900",
            kind === "mapLogo" ? "size-14" : "size-20",
            invalid && "border-destructive",
          )}
        >
          {converting ? (
            <LoaderCircleIcon className="size-4 animate-spin text-neutral-400" />
          ) : value === null ? (
            <ImageIcon className="size-5 text-neutral-500" />
          ) : (
            <ImagePreview image={value} />
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <input
            ref={input}
            id={inputId}
            type="file"
            accept={acceptedImages}
            aria-label={label}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file !== undefined) void pick(file);
            }}
            onBlur={onBlur}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={converting}
            aria-invalid={invalid}
            onClick={() => input.current?.click()}
          >
            {converting ? "Converting…" : value === null ? "Choose image" : "Replace image"}
          </Button>
          <span className="text-[0.625rem] text-muted-foreground">
            {value?._tag === "Picked"
              ? `WebP, ${formatBytes(value.bytes.byteLength)}`
              : `JPEG, PNG or WebP. Up to ${formatBytes(mediaKindRules[kind].maxBytes)} as WebP.`}
          </span>
        </div>
      </div>
      {error !== undefined && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function ImagePreview({ image }: { image: ImageChoice }) {
  const url = usePreviewUrl(image);
  return url === undefined ? null : <img src={url} alt="" className="size-full object-contain" />;
}

/** The URL to show `image` at. A picked image's object URL lives only as long as its preview. */
function usePreviewUrl(image: ImageChoice): string | undefined {
  const bytes = image._tag === "Picked" ? image.bytes : undefined;
  const [objectUrl, setObjectUrl] = useState<string>();
  useEffect(() => {
    if (bytes === undefined) return;
    // Schema types the bytes as backed by any `ArrayBufferLike`, which `Blob` won't take.
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/webp" }));
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setObjectUrl(undefined);
    };
  }, [bytes]);
  return image._tag === "Stored" ? mediaUrl(image.mediaId) : objectUrl;
}
