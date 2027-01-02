import type { Grenade } from "@cs-grenade/contracts/grenades";

import flash from "@/assets/grenades/flash.svg?url&no-inline";
import he from "@/assets/grenades/he.svg?url&no-inline";
import molotov from "@/assets/grenades/molotov.svg?url&no-inline";
import smoke from "@/assets/grenades/smoke.svg?url&no-inline";
import { cn } from "@/lib/utils";

const grenadeIcons: globalThis.Record<Grenade, string> = { smoke, flash, molotov, he };

export function GrenadeIcon({ grenade, className }: { grenade: Grenade; className?: string }) {
  const mask = `url("${grenadeIcons[grenade]}") center / contain no-repeat`;

  return (
    <span
      aria-hidden
      className={cn("inline-block size-5 shrink-0 bg-current", className)}
      style={{ mask, WebkitMask: mask }}
    />
  );
}
