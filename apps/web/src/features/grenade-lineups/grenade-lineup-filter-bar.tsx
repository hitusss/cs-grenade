import type { GrenadeLineupFilter } from "./grenade-lineup-filter";

import { GrenadePicker } from "@/features/grenades/grenade-picker";
import { SidePicker } from "@/features/sides/side-picker";
import { cn } from "@/lib/utils";

export function GrenadeLineupFilterBar({
  filter,
  onChange,
  className,
}: {
  filter: GrenadeLineupFilter;
  onChange: (filter: GrenadeLineupFilter) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end gap-6", className)}>
      <SidePicker value={filter.side} onChange={(side) => onChange({ ...filter, side })} />
      <GrenadePicker
        value={filter.grenade}
        onChange={(grenade) => onChange({ ...filter, grenade })}
      />
    </div>
  );
}
