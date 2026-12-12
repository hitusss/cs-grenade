import type { ImageKind } from "./convert-to-webp";

import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ImagePlusIcon,
  LoaderCircleIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { mediaKindRules } from "@cs-grenade/contracts/media";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { acceptedImages, conversionErrorMessage, convertToWebp } from "./convert-to-webp";
import { formatBytes } from "./format-bytes";
import { keyOf, picked, usePreviewUrl, type MediaChoice } from "./media-choice";

/**
 * Picks up to `max` JPEG, PNG or WebP images, converting each to WebP as it's picked.
 * They're shown in order, and can be moved and removed. `onConvertingChange` tells the
 * form while conversions run, so it can't save without the images still converting.
 */
export function ImagesPicker({
  kind,
  label,
  max,
  value,
  invalid,
  onAdd,
  onRemove,
  onMove,
  onConvertingChange,
}: {
  kind: ImageKind;
  label: string;
  max: number;
  value: ReadonlyArray<MediaChoice>;
  invalid: boolean;
  onAdd: (image: MediaChoice) => void;
  onRemove: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onConvertingChange: (converting: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const conversions = useRef(new Set<AbortController>());
  const [converting, setConverting] = useState(0);
  const [errors, setErrors] = useState<ReadonlyArray<string>>([]);

  useEffect(() => {
    const running = conversions.current;
    return () => running.forEach((controller) => controller.abort());
  }, []);

  const busy = converting > 0;
  useEffect(() => {
    if (!busy) return;
    onConvertingChange(true);
    return () => onConvertingChange(false);
  }, [busy, onConvertingChange]);

  const room = max - value.length - converting;

  const convert = async (file: File) => {
    const controller = new AbortController();
    conversions.current.add(controller);
    setConverting((count) => count + 1);
    const exit = await Effect.runPromiseExit(convertToWebp(file, kind), {
      signal: controller.signal,
    });
    conversions.current.delete(controller);
    if (controller.signal.aborted) return;
    setConverting((count) => count - 1);
    if (Exit.isSuccess(exit)) return onAdd(picked(exit.value));
    const failure = Cause.findErrorOption(exit.cause);
    const message = Option.isSome(failure)
      ? conversionErrorMessage(failure.value)
      : "Could not read this image. Try another file.";
    setErrors((current) => [...current, `${file.name}: ${message}`]);
  };

  const pick = (files: ReadonlyArray<File>) => {
    setErrors(
      files.length > room
        ? [`Only ${max} images fit, so ${files.length - room} of those weren't added.`]
        : [],
    );
    // One at a time, in the order picked, so they're added in that order.
    void files
      .slice(0, Math.max(0, room))
      .reduce((previous, file) => previous.then(() => convert(file)), Promise.resolve());
  };

  return (
    <div className="flex flex-col gap-2">
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
        {value.map((image, index) => (
          <li
            key={keyOf(image)}
            aria-label={`Image ${index + 1}`}
            className="group relative overflow-hidden rounded-md border border-border bg-neutral-900"
          >
            <ImageThumbnail image={image} />
            <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-black/60 p-1">
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-white hover:bg-white/20 hover:text-white"
                  aria-label={`Move image ${index + 1} earlier`}
                  disabled={index === 0}
                  onClick={() => onMove(index, index - 1)}
                >
                  <ArrowLeftIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-white hover:bg-white/20 hover:text-white"
                  aria-label={`Move image ${index + 1} later`}
                  disabled={index === value.length - 1}
                  onClick={() => onMove(index, index + 1)}
                >
                  <ArrowRightIcon />
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-white hover:bg-white/20 hover:text-white"
                aria-label={`Remove image ${index + 1}`}
                onClick={() => onRemove(index)}
              >
                <XIcon />
              </Button>
            </div>
          </li>
        ))}
        {Array.from({ length: converting }, (_, index) => (
          <li
            key={`converting-${index}`}
            aria-label="Converting image"
            className="grid aspect-video place-items-center rounded-md border border-dashed border-border"
          >
            <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" />
          </li>
        ))}
        {room > 0 && (
          <li>
            <button
              type="button"
              aria-invalid={invalid}
              className={cn(
                "flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
                invalid && "border-destructive",
              )}
              onClick={() => input.current?.click()}
            >
              <ImagePlusIcon className="size-5" />
              Add images
            </button>
          </li>
        )}
      </ol>
      <input
        ref={input}
        type="file"
        multiple
        accept={acceptedImages}
        aria-label={label}
        className="sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          pick(files);
        }}
      />
      <span className="text-[0.625rem] text-muted-foreground">
        Up to {max} JPEG, PNG or WebP images, each up to{" "}
        {formatBytes(mediaKindRules[kind].maxBytes)} as WebP.
      </span>
      {errors.map((error) => (
        <p key={error} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ))}
    </div>
  );
}

function ImageThumbnail({ image }: { image: MediaChoice }) {
  const url = usePreviewUrl(image, "image/webp");
  return url === undefined ? (
    <div className="aspect-video" />
  ) : (
    <img src={url} alt="" className="aspect-video w-full object-cover" />
  );
}
