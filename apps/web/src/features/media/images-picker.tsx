import type { ImageKind } from "./image-formats";
import type { MediaChoice } from "./media-choice";

import { Array, Effect, Option } from "effect";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ImagePlusIcon,
  LoaderCircleIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { imageConversionMessage } from "./image-conversion-message";
import { imageFormatsOf } from "./image-formats";
import {
  conversionErrorsOf,
  convertInOrder,
  ImageSelectionError,
  limitErrorOf,
  SelectedImage,
} from "./image-selection";
import { keyOf } from "./media-choice";
import { usePreviewUrl } from "./use-preview-url";
import { useReportConverting } from "./use-report-converting";

const selectionErrorMessage = (error: ImageSelectionError) =>
  ImageSelectionError.match(error, {
    ConversionFailed: ({ fileName, error }) =>
      `Could not add ${fileName}. ${imageConversionMessage(error)}`,
    ImageLimitExceeded: ({ maxImages, skipped }) =>
      `Could not add all images because the limit is ${maxImages}. Files skipped: ${skipped}. Remove an image and select a skipped file again.`,
    ConversionInterrupted: ({ fileName }) =>
      `Could not add ${fileName} because its conversion stopped unexpectedly. Try another file.`,
  });

export function ImagesPicker({
  kind,
  label,
  maxImages,
  value,
  invalid,
  onAdd,
  onRemove,
  onMove,
  onConvertingChange,
}: {
  kind: ImageKind;
  label: string;
  maxImages: number;
  value: ReadonlyArray<MediaChoice>;
  invalid: boolean;
  onAdd: (image: MediaChoice) => void;
  onRemove: (index: number) => void;
  onMove: (move: { readonly from: number; readonly to: number }) => void;
  onConvertingChange: (converting: boolean) => void;
}) {
  const formats = imageFormatsOf(kind);
  const input = useRef<HTMLInputElement>(null);
  const conversions = useRef(new globalThis.Set<AbortController>());
  const [converting, setConverting] = useState(0);
  const [errors, setErrors] = useState<ReadonlyArray<ImageSelectionError>>([]);

  useEffect(() => {
    const running = conversions.current;

    return () => {
      for (const controller of running) {
        controller.abort();
      }
    };
  }, []);

  const busy = converting > 0;
  useReportConverting(busy, onConvertingChange);

  const room = Math.max(0, maxImages - value.length - converting);

  const showConverted = (selected: SelectedImage) => {
    setConverting((count) => count - 1);
    SelectedImage.match(selected, {
      Added: ({ image }) => onAdd(image),
      Refused: ({ error }) => setErrors((current) => [...current, error]),
    });
  };

  const pick = (files: ReadonlyArray<File>) => {
    const limitError = limitErrorOf({ selected: files.length, room, maxImages });
    setErrors((current) => [
      ...(busy ? conversionErrorsOf(current) : []),
      ...Option.toArray(limitError),
    ]);

    const accepted = Array.take(files, room);
    const controller = new AbortController();
    conversions.current.add(controller);
    setConverting((count) => count + accepted.length);
    Effect.runFork(
      convertInOrder(accepted, { kind, onConverted: showConverted }).pipe(
        Effect.ensuring(Effect.sync(() => conversions.current.delete(controller))),
      ),
      { signal: controller.signal },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
        {Array.map(value, (image, index) => (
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
                  onClick={() => onMove({ from: index, to: index - 1 })}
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
                  onClick={() => onMove({ from: index, to: index + 1 })}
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
        {globalThis.Array.from({ length: converting }, (_, index) => (
          <li
            key={`converting-${index}`}
            aria-label="Converting image"
            className="grid aspect-video place-items-center rounded-md border border-dashed border-border"
          >
            <LoaderCircleIcon className="size-4 text-muted-foreground motion-safe:animate-spin" />
          </li>
        ))}
        {room > 0 && (
          <li>
            <button
              type="button"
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
        accept={formats.accept}
        aria-label={label}
        aria-invalid={invalid}
        className="sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          pick(files);
        }}
      />
      <span className="text-[0.625rem] text-muted-foreground">
        Up to {maxImages} images. {formats.label}.
      </span>
      <FieldError
        errors={Array.map(errors, (error) => ({ message: selectionErrorMessage(error) }))}
      />
    </div>
  );
}

function ImageThumbnail({ image }: { image: MediaChoice }) {
  const url = usePreviewUrl(image, "image/webp");

  return Option.isNone(url) ? (
    <div className="aspect-video" />
  ) : (
    <img src={url.value} alt="" className="aspect-video w-full object-cover" />
  );
}
