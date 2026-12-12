import type { Grenade } from "@cs-grenade/contracts/grenade-lineups";
import type { RadarPoint } from "@cs-grenade/contracts/maps";

import { MapMarker } from "@/features/maps/map-marker";
import { cn } from "@/lib/utils";
import { GrenadeIcon } from "./grenade-icon";

/** A Landing Spot: the Grenade's icon in a circle. */
export function LandingSpotMarker({
  point,
  grenade,
  label,
  selected = false,
  faded = false,
  onSelect,
}: {
  point: RadarPoint;
  grenade: Grenade;
  label: string;
  selected?: boolean;
  /** For Landing Spots shown only for reference, such as while placing another. */
  faded?: boolean;
  onSelect?: () => void;
}) {
  return (
    <MapMarker
      point={point}
      label={label}
      onSelect={onSelect}
      pressed={onSelect === undefined ? undefined : selected}
      zIndexOffset={selected ? 1000 : 0}
      className={cn(
        "size-9 rounded-full border-2 border-primary bg-primary/85 text-primary-foreground shadow-md shadow-black/40 transition-transform dark:text-neutral-100",
        onSelect !== undefined && "hover:scale-110",
        selected && "scale-110 border-white",
        faded && "opacity-50",
      )}
    >
      <GrenadeIcon grenade={grenade} className="size-5" />
    </MapMarker>
  );
}

/**
 * A Throw Position: a small circle. Several Grenade Lineups thrown from the same place
 * share one, showing how many, and choosing it lists them.
 */
export function ThrowPositionMarker({
  point,
  label,
  selected = false,
  onSelect,
  grenadeLineups,
  onOpenGrenadeLineup,
}: {
  point: RadarPoint;
  label: string;
  selected?: boolean;
  onSelect?: () => void;
  /** The Grenade Lineups thrown from here, when there are several. */
  grenadeLineups?: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly grenade: Grenade;
  }>;
  onOpenGrenadeLineup?: (grenadeLineupId: string) => void;
}) {
  const many = grenadeLineups !== undefined && grenadeLineups.length > 1;
  return (
    <MapMarker
      point={point}
      label={label}
      onSelect={many ? undefined : onSelect}
      popover={
        many
          ? (close) => (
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
          : undefined
      }
      zIndexOffset={500}
      // The circle is small, so the button around it is bigger, to be easy to hit.
      className="group size-6 rounded-full"
    >
      <span
        className={cn(
          "block size-3.5 rounded-full border-2 border-primary bg-primary/60 shadow-sm shadow-black/50 transition-transform",
          onSelect !== undefined && "group-hover:scale-125 group-focus-visible:scale-125",
          selected && "scale-125 bg-primary",
          many && "bg-primary",
        )}
      />
      {many && (
        <span
          aria-hidden
          className="absolute -top-1 -right-1.5 min-w-4 rounded-full bg-background px-1 text-[0.625rem] leading-4 font-semibold text-foreground tabular-nums shadow-sm ring-1 ring-primary"
        >
          {grenadeLineups.length}
        </span>
      )}
    </MapMarker>
  );
}
