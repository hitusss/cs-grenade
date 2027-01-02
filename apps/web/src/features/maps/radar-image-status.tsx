import { LoaderCircleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { RadarImage } from "./use-radar-image";

export function RadarImageStatus({
  name,
  image,
  onRetry,
}: {
  name: string;
  image: RadarImage;
  onRetry: () => void;
}) {
  return RadarImage.match(image, {
    Ready: () => null,
    Loading: () => (
      <p
        role="status"
        className="pointer-events-none absolute inset-0 z-1000 flex items-center justify-center gap-2 p-4 text-sm text-neutral-400"
      >
        <LoaderCircleIcon className="size-5 shrink-0 motion-safe:animate-spin" />
        <span className="min-w-0 wrap-anywhere">Loading {name}…</span>
      </p>
    ),
    Failed: () => (
      <div className="absolute inset-x-0 top-1/2 z-1000 flex -translate-y-1/2 flex-col items-center gap-3 p-4 text-center">
        <p role="alert" className="max-w-full text-sm wrap-anywhere text-neutral-200">
          Could not load {name} because its Radar image didn't load. Check your connection and try
          again.
        </p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </div>
    ),
  });
}
