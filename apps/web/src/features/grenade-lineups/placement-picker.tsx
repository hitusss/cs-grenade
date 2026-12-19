import type { ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";
import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { LandingSpot } from "@cs-grenade/sync";
import type { LandingSpotField } from "./grenade-lineup-form";
import type { RadarsUpperFloorFirst } from "@/features/maps/radar-order";

import { useState } from "react";

import { LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { SegmentedControl } from "@/components/segmented-control";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";
import { uppermostRadarOf } from "@/features/maps/radar-order";
import { cn } from "@/lib/utils";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";

const steps = ["landingSpot", "throwPosition"] as const;
type Step = (typeof steps)[number];

const stepNames: Record<Step, string> = {
  landingSpot: "1. Landing Spot",
  throwPosition: "2. Throw Position",
};

const nameOf = (landingSpot: LandingSpotField) =>
  landingSpot.name.trim() === "" ? "New Landing Spot" : landingSpot.name;

const instructions: Record<Step, string> = {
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
  radars: RadarsUpperFloorFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  landingSpot: LandingSpotField | null;
  throwPosition: ThrowPosition | null;
  invalid: boolean;
  onLandingSpotChange: (landingSpot: LandingSpotField) => void;
  onThrowPositionChange: (throwPosition: ThrowPosition) => void;
}) {
  const [step, setStep] = useState<Step>(landingSpot === null ? "landingSpot" : "throwPosition");
  const [radarId, setRadarId] = useState(landingSpot?.radarId ?? uppermostRadarOf(radars)?.id);
  const [problem, setProblem] = useState<string>();
  const radarNameOf = (id: string) => radars.find((radar) => radar.id === id)?.name;

  const chooseLandingSpot = (chosen: LandingSpotField) => {
    onLandingSpotChange(chosen);
    setProblem(undefined);
    setStep("throwPosition");
  };

  const pick = (pickedRadarId: string, point: RadarPoint) => {
    if (step === "landingSpot") {
      return chooseLandingSpot({
        _tag: "New",
        id: landingSpot?._tag === "New" ? landingSpot.id : LandingSpotId.make(crypto.randomUUID()),
        name: landingSpot?._tag === "New" ? landingSpot.name : "",
        radarId: pickedRadarId,
        x: point.x,
        y: point.y,
      });
    }
    if (landingSpot === null) {
      return setProblem("Place the Landing Spot first.");
    }
    setProblem(undefined);
    onThrowPositionChange({ radarId: RadarId.make(pickedRadarId), x: point.x, y: point.y });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Place"
          appearance="outline"
          options={steps}
          names={stepNames}
          value={step}
          onChange={(next) => {
            setStep(next);
            setProblem(undefined);
          }}
        />
        <p className="text-xs text-muted-foreground">{instructions[step]}</p>
      </div>
      <MapView
        className={cn("mx-auto w-full max-w-md", invalid && "ring-2 ring-destructive")}
        radars={radars}
        radarId={radarId}
        onRadarChange={setRadarId}
        picking
        onPick={pick}
        overlays={(shownRadarId) => (
          <>
            {step === "landingSpot" &&
              landingSpots
                .filter(
                  (existing) =>
                    existing.radarId === shownRadarId && existing.id !== landingSpot?.id,
                )
                .map((existing) => (
                  <LandingSpotMarker
                    key={existing.id}
                    compact
                    point={existing}
                    label={existing.name}
                    faded={landingSpot !== null}
                    onSelect={() =>
                      chooseLandingSpot({
                        _tag: "Existing",
                        id: existing.id,
                        radarId: existing.radarId,
                        name: existing.name,
                        x: existing.x,
                        y: existing.y,
                      })
                    }
                  />
                ))}
            {landingSpot !== null && (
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
                      : `${nameOf(landingSpot)}, on ${radarNameOf(landingSpot.radarId) ?? "another Radar"}`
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
      {problem !== undefined && (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
