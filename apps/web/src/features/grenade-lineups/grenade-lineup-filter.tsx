import { grenades, sides, type Grenade, type Side } from "@cs-grenade/contracts/grenade-lineups";

import { SegmentedControl } from "@/components/segmented-control";
import { cn } from "@/lib/utils";
import { GrenadeIcon, SideIcon } from "./grenade-icon";
import { grenadeLabels } from "./labels";

export interface GrenadeLineupFilter {
  readonly grenade: Grenade;
  readonly side: Side;
}

export const defaultFilter: GrenadeLineupFilter = { grenade: grenades[0], side: sides[0] };

export const matchesFilter = (
  grenadeLineup: { readonly grenade: Grenade; readonly side: Side },
  filter: GrenadeLineupFilter,
): boolean =>
  grenadeLineup.grenade === filter.grenade &&
  (filter.side === "any" || grenadeLineup.side === "any" || grenadeLineup.side === filter.side);

export const sideNames: Record<Side, string> = { any: "Any Side", ct: "CT", t: "T" };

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
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Side</span>
        <SegmentedControl
          label="Side"
          options={sides}
          value={filter.side}
          names={sideNames}
          onChange={(side) => onChange({ ...filter, side })}
          render={(side) => <SideIcon side={side} className="size-7" />}
          appearance="icons"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Grenade</span>
        <SegmentedControl
          label="Grenade"
          options={grenades}
          value={filter.grenade}
          names={grenadeLabels}
          onChange={(grenade) => onChange({ ...filter, grenade })}
          render={(grenade) => <GrenadeIcon grenade={grenade} className="size-6" />}
          appearance="icons"
        />
      </div>
    </div>
  );
}
