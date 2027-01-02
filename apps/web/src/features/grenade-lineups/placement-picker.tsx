import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";
import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { LandingSpot } from "@cs-grenade/sync";
import type { RadarsUppermostFirst } from "@/features/maps/viewed-radar";

import { Array, Option, pipe, Schema, Struct } from "effect";
import { SecureRandom } from "effect/crypto";
import { useState } from "react";

import { LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { SegmentedControl } from "@/components/segmented-control";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";
import { formatRadarName, shownRadarOf } from "@/features/maps/viewed-radar";
import { cn } from "@/lib/utils";
import { LandingSpotField } from "./grenade-lineup-form";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";

const Placement = Schema.TaggedUnion({
  landingSpot: { landingSpot: Schema.Option(LandingSpotField) },
  throwPosition: { landingSpot: LandingSpotField },
});
type Placement = typeof Placement.Type;
type Step = Placement["_tag"];

const steps = Struct.keys(Placement.cases);

const stepLabels: globalThis.Record<Step, string> = {
  landingSpot: "1. Landing Spot",
  throwPosition: "2. Throw Position",
};

const formatLandingSpotName = (landingSpot: LandingSpotField) =>
  landingSpot.name.trim() === "" ? "New Landing Spot" : landingSpot.name;

const instructions: globalThis.Record<Step, string> = {
  landingSpot: "Click a Landing Spot on the Radar to throw to it, or anywhere else to add one.",
  throwPosition:
    "Click where the player stands to throw. Switch Radars to throw from another floor.",
};

export function PlacementPicker({
  radars,
  landingSpots,
  landingSpot,
  throwPosition,
  invalid,
  onLandingSpotChange,
  onThrowPositionChange,
}: {
  radars: RadarsUppermostFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  landingSpot: Option.Option<LandingSpotField>;
  throwPosition: Option.Option<ThrowPosition>;
  invalid: boolean;
  onLandingSpotChange: (landingSpot: LandingSpotField) => void;
  onThrowPositionChange: (throwPosition: ThrowPosition) => void;
}) {
  const [reselecting, setReselecting] = useState(false);
  const placement = pipe(
    landingSpot,
    Option.filter(() => !reselecting),
    Option.match({
      onNone: (): Placement => Placement.cases.landingSpot.make({ landingSpot }),
      onSome: (landingSpot) => Placement.cases.throwPosition.make({ landingSpot }),
    }),
  );
  const step = placement._tag;
  const [radarId, setRadarId] = useState(() =>
    pipe(
      landingSpot,
      Option.map((placed) => placed.radarId),
      Option.orElse(() => Option.map(shownRadarOf(radars), ({ id }) => id)),
    ),
  );

  const chooseLandingSpot = (chosen: LandingSpotField) => {
    onLandingSpotChange(chosen);
    setReselecting(false);
  };

  const pick = (pickedRadarId: string, { x, y }: RadarPoint) =>
    Placement.match(placement, {
      landingSpot: ({ landingSpot }) => {
        const { id, name } = Option.getOrElse(
          Option.filter(landingSpot, LandingSpotField.guards.New),
          () => ({ id: LandingSpotId.make(SecureRandom.uuidV4Unsafe()), name: "" }),
        );

        chooseLandingSpot(
          LandingSpotField.cases.New.make({ id, name, radarId: pickedRadarId, x, y }),
        );
      },
      throwPosition: () => onThrowPositionChange({ radarId: RadarId.make(pickedRadarId), x, y }),
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Place"
          appearance="outline"
          options={steps}
          disabledOptions={Option.isNone(landingSpot) ? ["throwPosition"] : []}
          labels={stepLabels}
          value={step}
          onChange={(next) => setReselecting(next === "landingSpot")}
        />
        <p className="text-xs text-muted-foreground">{instructions[step]}</p>
      </div>
      <MapView
        className={cn("mx-auto w-full max-w-md", invalid && "ring-2 ring-destructive")}
        radars={radars}
        radarId={Option.getOrUndefined(radarId)}
        onRadarChange={(shown) => setRadarId(Option.some(shown))}
        placingMarker
        onPointSelect={pick}
        overlays={(shownRadarId) => {
          const throwPositionHere = Option.filter(
            throwPosition,
            (placed) => placed.radarId === shownRadarId,
          );

          return (
            <>
              {Placement.guards.landingSpot(placement) &&
                pipe(
                  landingSpots,
                  Array.filter(
                    (existing) =>
                      existing.radarId === shownRadarId &&
                      !Option.exists(landingSpot, ({ id }) => id === existing.id),
                  ),
                  Array.map((existing) => (
                    <LandingSpotMarker
                      key={existing.id}
                      compact
                      point={existing}
                      label={existing.name}
                      faded={Option.isSome(landingSpot)}
                      onSelect={() =>
                        chooseLandingSpot(
                          LandingSpotField.cases.Existing.make({
                            id: existing.id,
                            radarId: existing.radarId,
                            name: existing.name,
                            x: existing.x,
                            y: existing.y,
                          }),
                        )
                      }
                    />
                  )),
                )}
              {Option.isSome(landingSpot) && (
                <>
                  {Option.isSome(throwPositionHere) && (
                    <MapLine from={throwPositionHere.value} to={landingSpot.value} />
                  )}
                  <PlacedLandingSpot
                    landingSpot={landingSpot.value}
                    radars={radars}
                    shownRadarId={shownRadarId}
                  />
                </>
              )}
              {Option.isSome(throwPositionHere) && (
                <ThrowPositionMarker
                  point={throwPositionHere.value}
                  label="Throw Position"
                  selected
                />
              )}
            </>
          );
        }}
      />
    </div>
  );
}

function PlacedLandingSpot({
  landingSpot,
  radars,
  shownRadarId,
}: {
  landingSpot: LandingSpotField;
  radars: RadarsUppermostFirst;
  shownRadarId: string;
}) {
  const isHere = landingSpot.radarId === shownRadarId;
  const name = formatLandingSpotName(landingSpot);

  return (
    <LandingSpotMarker
      compact
      point={landingSpot}
      label={isHere ? name : `${name}, on ${formatRadarName(radars, landingSpot.radarId)}`}
      selected={isHere}
      faded={!isHere}
    />
  );
}
