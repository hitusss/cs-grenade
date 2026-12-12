import type { ReactNode } from "react";

import { grenades, sides, type Grenade, type Side } from "@cs-grenade/contracts/grenade-lineups";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { GrenadeIcon, SideIcon } from "./grenade-icon";
import { grenadeLabels } from "./labels";

/** Which Grenade Lineups a Map shows. */
export interface GrenadeLineupFilter {
  readonly grenade: Grenade;
  readonly side: Side;
}

export const defaultFilter: GrenadeLineupFilter = { grenade: grenades[0], side: sides[0] };

/** Any Side shows every Grenade Lineup; T or CT shows theirs and those either Side throws. */
export const matchesFilter = (
  grenadeLineup: { readonly grenade: Grenade; readonly side: Side },
  filter: GrenadeLineupFilter,
): boolean =>
  grenadeLineup.grenade === filter.grenade &&
  (filter.side === "any" || grenadeLineup.side === "any" || grenadeLineup.side === filter.side);

export const sideNames: Record<Side, string> = { any: "Any Side", ct: "CT", t: "T" };

/** Picks one of several options, side by side, as on the Map's filter. */
export function SegmentedChoice<A extends string>({
  id,
  label,
  options,
  value,
  onChange,
  names,
  render = (option) => names[option],
  className,
  itemClassName = "size-10 px-0!",
}: {
  id?: string;
  label: string;
  options: ReadonlyArray<A>;
  value: A;
  onChange: (value: A) => void;
  names: Record<A, string>;
  /** What each option shows. Its name, unless it's shown as an icon. */
  render?: (option: A) => ReactNode;
  className?: string;
  itemClassName?: string;
}) {
  return (
    <ToggleGroup
      id={id}
      aria-label={label}
      spacing={0}
      value={[value]}
      onValueChange={(values: ReadonlyArray<string>) => {
        // One option is always chosen, so pressing the chosen one again keeps it.
        const next = options.find((option) => values.includes(option));
        if (next !== undefined) onChange(next);
      }}
      className={cn("w-fit! overflow-hidden rounded-md bg-secondary shadow-sm", className)}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option}
          value={option}
          aria-label={names[option]}
          title={names[option]}
          className={cn(
            "rounded-none! text-neutral-100 hover:bg-white/10 hover:text-neutral-100 data-pressed:bg-primary data-pressed:text-primary-foreground dark:data-pressed:text-neutral-100",
            itemClassName,
          )}
        >
          {render(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Filters a Map's Grenade Lineups by Side and Grenade. */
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
        <SegmentedChoice
          label="Side"
          options={sides}
          value={filter.side}
          names={sideNames}
          onChange={(side) => onChange({ ...filter, side })}
          render={(side) => <SideIcon side={side} className="size-7" />}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Grenade</span>
        <SegmentedChoice
          label="Grenade"
          options={grenades}
          value={filter.grenade}
          names={grenadeLabels}
          onChange={(grenade) => onChange({ ...filter, grenade })}
          render={(grenade) => <GrenadeIcon grenade={grenade} className="size-6" />}
        />
      </div>
    </div>
  );
}
