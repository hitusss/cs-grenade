import type { MediaId } from "@cs-grenade/contracts/media";

import { mediaUrlOf } from "@cs-grenade/contracts/media";

import { cn } from "@/lib/utils";

export function MapLogo({ mediaId, className }: { mediaId: MediaId; className?: string }) {
  return (
    <img
      src={mediaUrlOf(mediaId)}
      alt=""
      loading="lazy"
      className={cn("size-8 shrink-0 rounded-md object-contain", className)}
    />
  );
}
