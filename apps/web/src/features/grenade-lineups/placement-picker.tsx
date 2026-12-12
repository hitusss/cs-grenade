import type { Grenade, ThrowPosition } from "@cs-grenade/contracts/grenade-lineups";
import type { RadarPoint } from "@cs-grenade/contracts/maps";
import type { LandingSpot } from "@cs-grenade/sync";
import type { LandingSpotField } from "./grenade-lineup-form";
import type { ViewedRadar } from "@/features/maps/map-view";

import { useState } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MapLine } from "@/features/maps/map-marker";
import { MapView } from "@/features/maps/map-view";
import { cn } from "@/lib/utils";
import { LandingSpotMarker, ThrowPositionMarker } from "./markers";

type Step = "landingSpot" | "throwPosition";

const nameOf = (landingSpot: LandingSpotField) =>
  landingSpot.name.trim() === "" ? "New Landing Spot" : landingSpot.name;

const instructions: Record<Step, string> = {
  landingSpot: "Click a Landing Spot on the Radar to throw to it, or anywhere else to add one.",
  throwPosition:
    "Click where the player stands to throw. Switch Radars to throw from another floor.",
};

/**
 * Places a Grenade Lineup on a Map: first its Landing Spot, picked from those already on
 * the Map or added, then its Throw Position, on any of the Map's Radars. Away from its
 * own Radar, the Landing Spot shows faded, as a guide to where it is below or above.
 */
export function PlacementPicker({
  radars,
  landingSpots,
  grenade,
  landingSpot,
  throwPosition,
  invalid,
  onLandingSpotChange,
  onThrowPositionChange,
}: {
  radars: ReadonlyArray<ViewedRadar>;
  /** The Landing Spots already on the Map. */
  landingSpots: ReadonlyArray<LandingSpot>;
  grenade: Grenade;
  landingSpot: LandingSpotField | null;
  throwPosition: ThrowPosition | null;
  invalid: boolean;
  onLandingSpotChange: (landingSpot: LandingSpotField) => void;
  onThrowPositionChange: (throwPosition: ThrowPosition) => void;
}) {
  const [step, setStep] = useState<Step>(landingSpot === null ? "landingSpot" : "throwPosition");
  const [radarId, setRadarId] = useState(landingSpot?.radarId ?? radars[0]?.id);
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
        // A Landing Spot added in this form keeps its id and name when it's moved.
        _tag: "New",
        id: landingSpot?._tag === "New" ? landingSpot.id : crypto.randomUUID(),
        name: landingSpot?._tag === "New" ? landingSpot.name : "",
        radarId: pickedRadarId,
        ...point,
      });
    }
    if (landingSpot === null) {
      return setProblem("Place the Landing Spot first.");
    }
    setProblem(undefined);
    onThrowPositionChange({ radarId: pickedRadarId, ...point });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          aria-label="Place"
          variant="outline"
          size="sm"
          spacing={0}
          value={[step]}
          onValueChange={(values: ReadonlyArray<string>) => {
            const next = values.find(
              (value): value is Step => value === "landingSpot" || value === "throwPosition",
            );
            if (next !== undefined) {
              setStep(next);
              setProblem(undefined);
            }
          }}
        >
          <ToggleGroupItem
            value="landingSpot"
            className="data-pressed:bg-primary data-pressed:text-primary-foreground"
          >
            1. Landing Spot
          </ToggleGroupItem>
          <ToggleGroupItem
            value="throwPosition"
            className="data-pressed:bg-primary data-pressed:text-primary-foreground"
          >
            2. Throw Position
          </ToggleGroupItem>
        </ToggleGroup>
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
                    point={existing}
                    grenade={grenade}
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
                  point={landingSpot}
                  grenade={grenade}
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
