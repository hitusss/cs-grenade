import type { ImageKind } from "./convert-to-webp";

import { Option } from "effect";
import { ImageIcon, LoaderCircleIcon } from "lucide-react";
import { useId, useRef } from "react";

import { mediaKindRules } from "@cs-grenade/contracts/media";
import { formatBytes } from "@cs-grenade/utils";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  acceptedImages,
  imageConversionMessage,
  ImageConversionError,
  convertToWebp,
} from "./convert-to-webp";
import { MediaChoice } from "./media-choice";
import { mediaConversion, useMediaConversion } from "./use-media-conversion";
import { usePreviewUrl } from "./use-preview-url";

const phases = mediaConversion(ImageConversionError);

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
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const { conversion, pick } = useMediaConversion({
    phases,
    convert: (file) => convertToWebp(file, kind),
    onChange,
    onConvertingChange,
  });

  const converting = phases.guards.Converting(conversion);
  const failureMessage = phases.match(conversion, {
    Idle: () => Option.none<string>(),
    Converting: () => Option.none<string>(),
    Failed: ({ error }) => Option.some(imageConversionMessage(error)),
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
            <LoaderCircleIcon className="size-4 animate-spin text-neutral-400" />
          ) : (
            preview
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
            aria-invalid={invalid}
            onClick={() => input.current?.click()}
          >
            {converting ? "Converting…" : action}
          </Button>
          <span className="text-[0.625rem] text-muted-foreground">
            {Option.isSome(pickedImage)
              ? `WebP, ${formatBytes(pickedImage.value.bytes.byteLength)}`
              : `JPEG, PNG or WebP. Up to ${formatBytes(mediaKindRules[kind].maxBytes)} as WebP.`}
          </span>
        </div>
      </div>
      {Option.isSome(failureMessage) && (
        <p role="alert" className="text-xs text-destructive">
          {failureMessage.value}
        </p>
      )}
    </div>
  );
}

function ImagePreview({ image }: { image: MediaChoice }) {
  const url = usePreviewUrl(image, "image/webp");
  return url === undefined ? null : <img src={url} alt="" className="size-full object-contain" />;
}
