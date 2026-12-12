import type { Grenade, Side } from "@cs-grenade/contracts/grenade-lineups";

import flash from "@/assets/grenades/flash.svg?url&no-inline";
import he from "@/assets/grenades/he.svg?url&no-inline";
import molotov from "@/assets/grenades/molotov.svg?url&no-inline";
import smoke from "@/assets/grenades/smoke.svg?url&no-inline";
import anySide from "@/assets/sides/any.svg?url&no-inline";
import ctSide from "@/assets/sides/ct.svg?url&no-inline";
import tSide from "@/assets/sides/t.svg?url&no-inline";
import { cn } from "@/lib/utils";

const grenadeIcons: Record<Grenade, string> = { smoke, flash, molotov, he };

const sideIcons: Record<Side, string> = { any: anySide, ct: ctSide, t: tSide };

/**
 * A Grenade's silhouette, in the current text color. The icon is used as a mask, so it
 * follows the color of whatever it sits on.
 */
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

/** The emblem of a Side, or both halves for a Grenade Lineup either Side can throw. */
export function SideIcon({ side, className }: { side: Side; className?: string }) {
  return (
    <img src={sideIcons[side]} alt="" className={cn("size-6 shrink-0 rounded-full", className)} />
  );
}
