import type { MediaId } from "@cs-grenade/contracts/media";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Array, Option } from "effect";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { mediaUrlOf } from "@cs-grenade/contracts/media";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const lightboxButton =
  "size-11 rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-30 dark:hover:bg-white/15";

export function ImageGallery({
  mediaIds,
  title,
}: {
  mediaIds: ReadonlyArray<MediaId>;
  title: string;
}) {
  const [index, setIndex] = useState(0);
  const [enlarged, setEnlarged] = useState(false);
  const shown = Math.min(index, mediaIds.length - 1);
  const thumbnails = useRef<HTMLOListElement>(null);
  const show = (next: number) => setIndex(Math.max(0, Math.min(mediaIds.length - 1, next)));

  useEffect(() => {
    thumbnails.current?.children[shown]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [shown]);

  const activeMediaId = Array.get(mediaIds, shown);
  if (Option.isNone(activeMediaId)) {
    return null;
  }

  const mediaId = activeMediaId.value;
  const many = mediaIds.length > 1;
  const alt = many ? `Image ${shown + 1} of ${mediaIds.length}` : `Image of ${title}`;

  const arrowKeys = (event: React.KeyboardEvent) => {
    if (!many || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const next = shown + (event.key === "ArrowLeft" ? -1 : 1);
    show(next);

    if (event.target instanceof Node && thumbnails.current?.contains(event.target)) {
      thumbnails.current.children[next]?.querySelector("button")?.focus({ preventScroll: true });
    }
  };

  const arrow = (direction: "previous" | "next", lightbox = false) => {
    const previous = direction === "previous";
    const Icon = previous ? ChevronLeftIcon : ChevronRightIcon;

    return (
      <Button
        variant={lightbox ? "ghost" : "secondary"}
        size="icon-lg"
        className={lightbox ? lightboxButton : undefined}
        aria-label={previous ? "Previous image" : "Next image"}
        disabled={previous ? shown === 0 : shown === mediaIds.length - 1}
        onClick={() => show(shown + (previous ? -1 : 1))}
      >
        <Icon className={lightbox ? "size-5" : undefined} />
      </Button>
    );
  };

  const position = many && (
    <figcaption
      aria-live="polite"
      className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-[0.625rem] text-white tabular-nums"
    >
      {shown + 1} / {mediaIds.length}
    </figcaption>
  );

  return (
    <section
      aria-roledescription="carousel"
      aria-label={`Images of ${title}`}
      className="flex flex-col gap-4"
      onKeyDown={arrowKeys}
    >
      <div className="flex items-center gap-2 sm:gap-3">
        {many && arrow("previous")}
        <figure className="relative flex-1 overflow-hidden rounded-md bg-black">
          <button
            type="button"
            aria-label={`Enlarge ${many ? `image ${shown + 1}` : "image"}`}
            className="block w-full cursor-zoom-in focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset"
            onClick={() => setEnlarged(true)}
          >
            <img
              key={mediaId}
              src={mediaUrlOf(mediaId)}
              alt={alt}
              className="aspect-video w-full object-contain"
            />
          </button>
          {position}
        </figure>
        {many && arrow("next")}
      </div>
      <Dialog open={enlarged} onOpenChange={setEnlarged}>
        <DialogPortal>
          <DialogOverlay forceRender />
          <DialogPrimitive.Popup
            onKeyDown={arrowKeys}
            className="pointer-events-none fixed inset-4 z-50 grid grid-rows-[minmax(0,1fr)_auto] justify-items-center gap-3 text-white duration-100 outline-none sm:inset-x-6 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            <DialogTitle className="sr-only">{title}</DialogTitle>
            <div className="[container-type:size] grid size-full grid-cols-1 place-items-center">
              <img
                key={mediaId}
                src={mediaUrlOf(mediaId)}
                alt={alt}
                className="pointer-events-auto w-[calc(100cqh*var(--image-ratio))] max-w-full"
                onLoad={({ currentTarget: image }) => {
                  image.style.setProperty(
                    "--image-ratio",
                    globalThis.String(image.naturalWidth / image.naturalHeight),
                  );
                }}
              />
            </div>
            <div className="pointer-events-auto flex items-center rounded-full bg-black/75 p-1 shadow-lg ring-1 ring-white/15 backdrop-blur-md">
              {many && (
                <>
                  {arrow("previous", true)}
                  <span aria-live="polite" className="px-3 text-sm font-medium tabular-nums">
                    {shown + 1} <span className="text-white/50">/</span> {mediaIds.length}
                  </span>
                  {arrow("next", true)}
                  <div className="mx-1 h-5 w-px bg-white/20" />
                </>
              )}
              <DialogClose
                render={<Button variant="ghost" size="icon-lg" className={lightboxButton} />}
                aria-label="Close"
              >
                <XIcon className="size-5" />
              </DialogClose>
            </div>
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>
      {many && (
        <ol ref={thumbnails} className="flex gap-3 overflow-x-auto p-1 sm:px-12">
          {Array.map(mediaIds, (id, position) => (
            <li key={id} className="shrink-0">
              <button
                type="button"
                aria-label={`Show image ${position + 1}`}
                aria-current={position === shown}
                className={cn(
                  "block overflow-hidden rounded-md border-2 border-transparent opacity-70 transition hover:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  position === shown && "border-primary opacity-100",
                )}
                onClick={() => show(position)}
              >
                <img
                  src={mediaUrlOf(id)}
                  alt=""
                  loading="lazy"
                  className="aspect-video w-28 bg-black object-cover sm:w-36"
                />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function VideoPlayer({ mediaId, title }: { mediaId: MediaId; title: string }) {
  return (
    <video
      src={mediaUrlOf(mediaId)}
      controls
      playsInline
      preload="metadata"
      aria-label={`Video of ${title}`}
      className="aspect-video w-full rounded-md bg-black"
    />
  );
}
