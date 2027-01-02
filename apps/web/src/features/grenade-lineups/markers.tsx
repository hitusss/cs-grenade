import type { Grenade } from "@cs-grenade/contracts/grenades";
import type { RadarPoint } from "@cs-grenade/contracts/maps";

import { Array, Option } from "effect";

import { GrenadeIcon } from "@/features/grenades/grenade-icon";
import { MapMarker } from "@/features/maps/map-marker";
import { MarkerAction } from "@/features/maps/marker-action";
import { cn } from "@/lib/utils";

interface MarkedGrenadeLineup {
  readonly id: string;
  readonly name: string;
  readonly grenade: Grenade;
}

interface MarkerProps {
  point: RadarPoint;
  label: string;
  selected?: boolean;
  onSelect?: () => void;
  disabled?: boolean;
  grenadeLineups?: ReadonlyArray<MarkedGrenadeLineup>;
  onOpenGrenadeLineup?: ((grenadeLineupId: string) => void) | undefined;
}

const markerActionOf = ({
  label,
  grenadeLineups = [],
  onSelect,
  onOpenGrenadeLineup,
  disabled,
}: MarkerProps): MarkerAction => {
  if (disabled) {
    return MarkerAction.None();
  }

  if (grenadeLineups.length > 1) {
    return MarkerAction.Choose({
      renderChoices: (close) => (
        <GrenadeLineupChoices
          label={label}
          grenadeLineups={grenadeLineups}
          onChoose={(grenadeLineupId) => {
            close();
            onOpenGrenadeLineup?.(grenadeLineupId);
          }}
        />
      ),
    });
  }

  if (onSelect !== undefined) {
    return MarkerAction.Select({ onSelect });
  }

  const only = Array.head(grenadeLineups);

  return Option.isSome(only) && onOpenGrenadeLineup !== undefined
    ? MarkerAction.Select({ onSelect: () => onOpenGrenadeLineup(only.value.id) })
    : MarkerAction.None();
};

function GrenadeLineupChoices({
  label,
  grenadeLineups,
  onChoose,
}: {
  label: string;
  grenadeLineups: ReadonlyArray<MarkedGrenadeLineup>;
  onChoose: (grenadeLineupId: string) => void;
}) {
  return (
    <>
      <p className="px-2 pt-1 pb-1.5 text-muted-foreground">{label}</p>
      <ul aria-label={label} className="flex flex-col">
        {Array.map(grenadeLineups, (grenadeLineup) => (
          <li key={grenadeLineup.id}>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              onClick={() => onChoose(grenadeLineup.id)}
            >
              <GrenadeIcon grenade={grenadeLineup.grenade} className="size-4 shrink-0" />
              <span className="truncate">{grenadeLineup.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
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
  const action = markerActionOf(props);

  return (
    <MapMarker
      point={point}
      label={label}
      action={action}
      selected={onSelect === undefined ? undefined : selected}
      stackingPriority={selected ? 1000 : 0}
      className={cn(
        "rounded-full border-2 border-primary bg-primary/85 text-primary-foreground shadow-md shadow-black/40 transition-transform dark:text-neutral-100",
        props.compact ? "size-6" : "size-9",
        !MarkerAction.$is("None")(action) && "hover:scale-110",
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
  const action = markerActionOf(props);
  const count = grenadeLineups?.length ?? 0;

  return (
    <MapMarker
      point={point}
      label={label}
      action={action}
      stackingPriority={500}
      className="group size-6 rounded-full"
    >
      <span
        className={cn(
          "block size-3.5 rounded-full border-2 border-primary bg-primary/60 shadow-sm shadow-black/50 transition-transform",
          !MarkerAction.$is("None")(action) &&
            "group-hover:scale-125 group-focus-visible:scale-125",
          selected && "scale-125 bg-primary",
          count > 1 && "bg-primary",
        )}
      />
      <MarkerCount count={count} />
    </MapMarker>
  );
}
