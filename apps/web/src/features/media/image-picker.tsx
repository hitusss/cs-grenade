import type { ImageKind } from "./image-formats";

import { Match, Option } from "effect";
import { ImageIcon, LoaderCircleIcon } from "lucide-react";
import { useId, useRef } from "react";

import { svgProblemMessage } from "@cs-grenade/contracts/media-messages";
import { storedTypeOf } from "@cs-grenade/contracts/media-type";
import { formatBytes } from "@cs-grenade/utils";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { imageConversionMessage } from "./image-conversion-message";
import { imageFormatsOf } from "./image-formats";
import { MediaChoice } from "./media-choice";
import { prepareImage, PrepareImageError, SvgFailure } from "./prepare-image";
import { mediaConversion, useMediaConversion } from "./use-media-conversion";
import { usePreviewUrl } from "./use-preview-url";

const phases = mediaConversion(PrepareImageError);

const prepareImageMessage = (error: PrepareImageError) =>
  Match.valueTags(error, {
    ImageConversionError: imageConversionMessage,
    SvgError: ({ reason }) =>
      SvgFailure.match(reason, {
        UnusableSvg: ({ problem }) => svgProblemMessage(problem),
        SvgTooLarge: ({ maxBytes }) =>
          `Could not use this SVG because it is larger than ${formatBytes(maxBytes)}. Simplify it and export it again.`,
        SvgCheckUnavailable: () =>
          "Could not check this SVG because the SVG checker didn't load. Check your connection and try again.",
      }),
  });

export function ImagePicker({
  kind,
  label,
  value: imageChoice,
  invalid,
  onChange,
  onBlur,
  onConvertingChange,
  className,
}: {
  kind: ImageKind;
  label: string;
  value: Option.Option<MediaChoice>;
  invalid: boolean;
  onChange: (imageChoice: Option.Option<MediaChoice>) => void;
  onBlur: () => void;
  onConvertingChange: (converting: boolean) => void;
  className?: string;
}) {
  const formats = imageFormatsOf(kind);
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const { conversion, pick } = useMediaConversion({
    phases,
    convert: (file) => prepareImage(file, kind),
    onChange,
    onConvertingChange,
  });

  const converting = phases.guards.Converting(conversion);
  const failureMessage = phases.match(conversion, {
    Idle: () => Option.none<string>(),
    Converting: () => Option.none<string>(),
    Failed: ({ error }) => Option.some(prepareImageMessage(error)),
    Interrupted: () => Option.some("Image conversion stopped unexpectedly. Try another file."),
  });
  const preview = Option.match(imageChoice, {
    onNone: () => <ImageIcon className="size-5 text-neutral-500" />,
    onSome: (image) => <ImagePreview image={image} />,
  });
  const action = Option.isNone(imageChoice) ? "Choose image" : "Replace image";
  const pickedImage = Option.filter(imageChoice, MediaChoice.guards.Picked);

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
            <LoaderCircleIcon className="size-4 text-neutral-400 motion-safe:animate-spin" />
          ) : (
            preview
          )}
        </div>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <input
            ref={input}
            id={inputId}
            type="file"
            accept={formats.accept}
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
            onBlur={onBlur}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={converting}
            className={cn(
              invalid &&
                "border-destructive ring-2 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
            )}
            onClick={() => input.current?.click()}
          >
            {converting ? "Converting…" : action}
          </Button>
          <span className="text-[0.625rem] text-muted-foreground">
            {Option.isSome(pickedImage)
              ? formatBytes(pickedImage.value.bytes.byteLength)
              : `${formats.label}.`}
          </span>
        </div>
      </div>
      {Option.isSome(failureMessage) && <FieldError>{failureMessage.value}</FieldError>}
    </div>
  );
}

function ImagePreview({ image }: { image: MediaChoice }) {
  const mimeType = MediaChoice.guards.Picked(image) ? storedTypeOf(image.bytes) : Option.none();
  const url = usePreviewUrl(
    image,
    Option.getOrElse(mimeType, () => "image/webp"),
  );

  return Option.isNone(url) ? null : (
    <img src={url.value} alt="" className="size-full object-contain" />
  );
}
