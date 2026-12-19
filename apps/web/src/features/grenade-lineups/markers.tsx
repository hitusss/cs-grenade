import type { Grenade } from "@cs-grenade/contracts/grenade-lineups";
import type { RadarPoint } from "@cs-grenade/contracts/maps";

import { MapMarker } from "@/features/maps/map-marker";
import { cn } from "@/lib/utils";
import { GrenadeIcon } from "./grenade-icon";

interface MarkerProps {
  point: RadarPoint;
  label: string;
  selected?: boolean;
  onSelect?: () => void;
  disabled?: boolean;
  grenadeLineups?: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly grenade: Grenade;
  }>;
  onOpenGrenadeLineup?: ((grenadeLineupId: string) => void) | undefined;
}

function markerActions({
  label,
  grenadeLineups,
  onSelect,
  onOpenGrenadeLineup,
  disabled,
}: MarkerProps) {
  if (disabled) return { onSelect: undefined, popover: undefined };
  const many = grenadeLineups !== undefined && grenadeLineups.length > 1;
  const first = grenadeLineups?.[0];
  return {
    onSelect: many
      ? undefined
      : (onSelect ??
        (first && onOpenGrenadeLineup ? () => onOpenGrenadeLineup(first.id) : undefined)),
    popover: many
      ? (close: () => void) => (
          <>
            <p className="px-2 pt-1 pb-1.5 text-muted-foreground">{label}</p>
            <ul aria-label={label} className="flex flex-col">
              {grenadeLineups.map((grenadeLineup) => (
                <li key={grenadeLineup.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    onClick={() => {
                      close();
                      onOpenGrenadeLineup?.(grenadeLineup.id);
                    }}
                  >
                    <GrenadeIcon grenade={grenadeLineup.grenade} className="size-4 shrink-0" />
                    <span className="truncate">{grenadeLineup.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )
      : undefined,
  };
}

function MarkerCount({ count }: { count: number }) {
  return count > 1 ? (
    <span
      aria-hidden
      className="absolute -top-1 -right-1.5 min-w-4 rounded-full bg-background px-1 text-[0.625rem] leading-4 font-semibold text-foreground tabular-nums shadow-sm ring-1 ring-primary"
    >
      {count}
    </span>
  ) : null;
}

export function LandingSpotMarker(
  props: MarkerProps & {
    grenade?: Grenade | undefined;
    faded?: boolean;
    compact?: boolean;
  },
) {
  const {
    point,
    label,
    grenade,
    selected = false,
    faded = false,
    onSelect,
    grenadeLineups,
  } = props;
  const actions = markerActions(props);
  return (
    <MapMarker
      point={point}
      label={label}
      {...actions}
      pressed={onSelect === undefined ? undefined : selected}
      zIndexOffset={selected ? 1000 : 0}
      className={cn(
        "rounded-full border-2 border-primary bg-primary/85 text-primary-foreground shadow-md shadow-black/40 transition-transform dark:text-neutral-100",
        props.compact ? "size-6" : "size-9",
        (actions.onSelect || actions.popover) && "hover:scale-110",
        selected && "scale-110 border-white",
        faded && "opacity-50",
      )}
    >
      {grenade !== undefined && <GrenadeIcon grenade={grenade} className="size-5" />}
      <MarkerCount count={grenadeLineups?.length ?? 0} />
    </MapMarker>
  );
}

export function ThrowPositionMarker(props: MarkerProps) {
  const { point, label, selected = false, grenadeLineups } = props;
  const actions = markerActions(props);
  const count = grenadeLineups?.length ?? 0;
  return (
    <MapMarker
      point={point}
      label={label}
      {...actions}
      zIndexOffset={500}
      className="group size-6 rounded-full"
    >
      <span
        className={cn(
          "block size-3.5 rounded-full border-2 border-primary bg-primary/60 shadow-sm shadow-black/50 transition-transform",
          (actions.onSelect || actions.popover) &&
            "group-hover:scale-125 group-focus-visible:scale-125",
          selected && "scale-125 bg-primary",
          count > 1 && "bg-primary",
        )}
      />
      <MarkerCount count={count} />
    </MapMarker>
  );
}
