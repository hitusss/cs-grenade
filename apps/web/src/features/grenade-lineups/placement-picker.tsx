import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";
import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { LandingSpot } from "@cs-grenade/sync";
import type { RadarsUpperFloorFirst } from "@/features/maps/viewed-radar";

import { Array, Option, pipe, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { useState } from "react";

import { LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { SegmentedControl } from "@/components/segmented-control";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";
import { radarForView } from "@/features/maps/viewed-radar";
import { cn } from "@/lib/utils";
import { LandingSpotField } from "./grenade-lineup-form";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";

const Placement = Schema.TaggedUnion({
  landingSpot: { landingSpot: Schema.UndefinedOr(LandingSpotField) },
  throwPosition: { landingSpot: LandingSpotField },
});
type Placement = typeof Placement.Type;
type Step = Placement["_tag"];

const steps = ["landingSpot", "throwPosition"] as const;

const stepNames: globalThis.Record<Step, string> = {
  landingSpot: "1. Landing Spot",
  throwPosition: "2. Throw Position",
};

const nameOf = (landingSpot: LandingSpotField) =>
  landingSpot.name.trim() === "" ? "New Landing Spot" : landingSpot.name;

const instructions: globalThis.Record<Step, string> = {
  landingSpot: "Click a Landing Spot on the Radar to throw to it, or anywhere else to add one.",
  throwPosition:
    "Click where the player stands to throw. Switch Radars to throw from another floor.",
};

export function PlacementPicker({
  radars,
  landingSpots,
  landingSpot: landingSpotField,
  throwPosition: throwPositionField,
  invalid,
  onLandingSpotChange,
  onThrowPositionChange,
}: {
  radars: RadarsUpperFloorFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  landingSpot: Option.Option<LandingSpotField>;
  throwPosition: Option.Option<ThrowPosition>;
  invalid: boolean;
  onLandingSpotChange: (landingSpot: LandingSpotField) => void;
  onThrowPositionChange: (throwPosition: ThrowPosition) => void;
}) {
  const [reselecting, setReselecting] = useState(false);
  const selected = Option.getOrUndefined(landingSpotField);
  const placement =
    selected === undefined || reselecting
      ? Placement.cases.landingSpot.make({ landingSpot: selected })
      : Placement.cases.throwPosition.make({ landingSpot: selected });
  const { _tag: step, landingSpot } = placement;
  const throwPosition = Option.getOrUndefined(throwPositionField);
  const [radarId, setRadarId] = useState(
    landingSpot?.radarId ?? Option.getOrUndefined(radarForView(radars))?.id,
  );
  const radarNameOf = (id: string) =>
    pipe(
      radars,
      Array.findFirst((radar) => radar.id === id),
      Option.map((radar) => radar.name),
      Option.getOrElse(() => "another Radar"),
    );

  const chooseLandingSpot = (chosen: LandingSpotField) => {
    onLandingSpotChange(chosen);
    setReselecting(false);
  };

  const pick = (pickedRadarId: string, point: RadarPoint) => {
    if (step === "landingSpot") {
      const draft =
        landingSpot !== undefined && LandingSpotField.guards.New(landingSpot)
          ? landingSpot
          : undefined;

      chooseLandingSpot(
        LandingSpotField.cases.New.make({
          id: draft?.id ?? LandingSpotId.make(SecureRandom.uuidV4Unsafe()),
          name: draft?.name ?? "",
          radarId: pickedRadarId,
          x: point.x,
          y: point.y,
        }),
      );
    } else {
      onThrowPositionChange({ radarId: RadarId.make(pickedRadarId), x: point.x, y: point.y });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Place"
          appearance="outline"
          options={steps}
          disabledOptions={landingSpot === undefined ? ["throwPosition"] : []}
          names={stepNames}
          value={step}
          onChange={(next) => setReselecting(next === "landingSpot")}
        />
        <p className="text-xs text-muted-foreground">{instructions[step]}</p>
      </div>
      <MapView
        className={cn("mx-auto w-full max-w-md", invalid && "ring-2 ring-destructive")}
        radars={radars}
        radarId={radarId}
        onRadarChange={setRadarId}
        placingMarker
        onPointSelect={pick}
        overlays={(shownRadarId) => (
          <>
            {step === "landingSpot" &&
              pipe(
                landingSpots,
                Array.filter(
                  (existing) =>
                    existing.radarId === shownRadarId && existing.id !== landingSpot?.id,
                ),
                Array.map((existing) => (
                  <LandingSpotMarker
                    key={existing.id}
                    compact
                    point={existing}
                    label={existing.name}
                    faded={landingSpot !== undefined}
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
            {landingSpot !== undefined && (
              <>
                {throwPosition?.radarId === shownRadarId && (
                  <MapLine from={throwPosition} to={landingSpot} />
                )}
                <LandingSpotMarker
                  compact
                  point={landingSpot}
                  label={
                    landingSpot.radarId === shownRadarId
                      ? nameOf(landingSpot)
                      : `${nameOf(landingSpot)}, on ${radarNameOf(landingSpot.radarId)}`
                  }
                  selected={landingSpot.radarId === shownRadarId}
                  faded={landingSpot.radarId !== shownRadarId}
                />
              </>
            )}
            {throwPosition?.radarId === shownRadarId && (
              <ThrowPositionMarker point={throwPosition} label="Throw Position" selected />
            )}
          </>
        )}
      />
    </div>
  );
}
