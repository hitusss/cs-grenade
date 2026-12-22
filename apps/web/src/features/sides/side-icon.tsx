import type { Side } from "@cs-grenade/contracts/sides";

import anySide from "@/assets/sides/any.svg?url&no-inline";
import ctSide from "@/assets/sides/ct.svg?url&no-inline";
import tSide from "@/assets/sides/t.svg?url&no-inline";
import { cn } from "@/lib/utils";

const sideIcons: globalThis.Record<Side, string> = { any: anySide, ct: ctSide, t: tSide };

export function SideIcon({ side, className }: { side: Side; className?: string }) {
  return (
    <img src={sideIcons[side]} alt="" className={cn("size-6 shrink-0 rounded-full", className)} />
  );
}
