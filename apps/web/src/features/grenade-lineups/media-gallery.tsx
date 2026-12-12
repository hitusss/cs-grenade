import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { mediaUrl, type MediaId } from "@cs-grenade/contracts/media";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * A Grenade Lineup's images, one large at a time, with thumbnails of all of them below.
 * The arrow keys move between them while the gallery has focus. Clicking the large one
 * shows it as big as the screen allows.
 */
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

  const mediaId = mediaIds[shown];
  if (mediaId === undefined) return null;
  const many = mediaIds.length > 1;
  const alt = many ? `Image ${shown + 1} of ${mediaIds.length}` : `Image of ${title}`;
  const arrowKeys = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowLeft") show(shown - 1);
    if (event.key === "ArrowRight") show(shown + 1);
  };
  const previous = (
    <Button
      variant="secondary"
      size="icon-lg"
      aria-label="Previous image"
      disabled={shown === 0}
      onClick={() => show(shown - 1)}
    >
      <ChevronLeftIcon />
    </Button>
  );
  const next = (
    <Button
      variant="secondary"
      size="icon-lg"
      aria-label="Next image"
      disabled={shown === mediaIds.length - 1}
      onClick={() => show(shown + 1)}
    >
      <ChevronRightIcon />
    </Button>
  );
  const position = many && (
    <figcaption className="absolute right-2 bottom-2 rounded bg-black/70 px-1.5 py-0.5 text-[0.625rem] text-white tabular-nums">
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
        {many && previous}
        <figure className="relative flex-1 overflow-hidden rounded-md bg-black">
          <button
            type="button"
            aria-label={`Enlarge ${many ? `image ${shown + 1}` : "image"}`}
            className="block w-full cursor-zoom-in focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset"
            onClick={() => setEnlarged(true)}
          >
            <img
              key={mediaId}
              src={mediaUrl(mediaId)}
              alt={alt}
              className="aspect-video w-full object-contain"
            />
          </button>
          {position}
        </figure>
        {many && next}
      </div>
      <Dialog open={enlarged} onOpenChange={setEnlarged}>
        <DialogContent
          className="flex h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] items-center gap-2 bg-black p-2 text-white sm:max-w-[calc(100vw-2rem)] sm:gap-3 sm:p-3"
          onKeyDown={arrowKeys}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          {many && previous}
          <figure className="relative flex h-full min-w-0 flex-1 items-center justify-center">
            <img
              key={mediaId}
              src={mediaUrl(mediaId)}
              alt={alt}
              className="max-h-full max-w-full object-contain"
            />
            {position}
          </figure>
          {many && next}
        </DialogContent>
      </Dialog>
      {many && (
        <ol ref={thumbnails} className="flex gap-3 overflow-x-auto px-12 pb-1">
          {mediaIds.map((id, position) => (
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
                  src={mediaUrl(id)}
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

/** A Grenade Lineup's video, streamed as it plays. */
export function VideoPlayer({ mediaId, title }: { mediaId: MediaId; title: string }) {
  return (
    <video
      src={mediaUrl(mediaId)}
      controls
      playsInline
      preload="metadata"
      aria-label={`Video of ${title}`}
      className="aspect-video w-full rounded-md bg-black"
    />
  );
}
