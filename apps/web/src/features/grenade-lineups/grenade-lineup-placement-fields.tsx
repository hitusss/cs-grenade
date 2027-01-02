import type { LandingSpot } from "@cs-grenade/sync";
import type { GrenadeLineupForm } from "./use-grenade-lineup-form";
import type { RadarsUppermostFirst } from "@/features/maps/viewed-radar";

import { Option } from "effect";

import { TextField } from "@/components/text-field";
import { FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field";
import { invalidOf } from "@/lib/form";
import { LandingSpotField } from "./grenade-lineup-form";
import { PlacementPicker } from "./placement-picker";

export function GrenadeLineupPlacementFields({
  form,
  radars,
  landingSpots,
}: {
  form: GrenadeLineupForm;
  radars: RadarsUppermostFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
}) {
  return (
    <FieldSet>
      <FieldLegend>Where</FieldLegend>
      <form.Field name="landingSpot">
        {(landingSpotField) => (
          <form.Field name="throwPosition">
            {(throwField) => {
              const { value: landingSpot, meta: landingSpotMeta } = landingSpotField.state;
              const { value: throwPosition, meta: throwMeta } = throwField.state;
              const newLandingSpot = Option.filter(landingSpot, LandingSpotField.guards.New);
              const existingLandingSpot = Option.filter(
                landingSpot,
                LandingSpotField.guards.Existing,
              );

              return (
                <>
                  <PlacementPicker
                    radars={radars}
                    landingSpots={landingSpots}
                    landingSpot={landingSpot}
                    throwPosition={throwPosition}
                    invalid={invalidOf(landingSpotMeta) || invalidOf(throwMeta)}
                    onLandingSpotChange={(next) => {
                      landingSpotField.handleChange(Option.some(next));
                      landingSpotField.handleBlur();
                    }}
                    onThrowPositionChange={(next) => {
                      throwField.handleChange(Option.some(next));
                      throwField.handleBlur();
                    }}
                  />
                  {Option.isSome(newLandingSpot) && (
                    <TextField
                      label="Landing Spot name"
                      placeholder="Window"
                      value={newLandingSpot.value.name}
                      meta={landingSpotMeta}
                      onBlur={landingSpotField.handleBlur}
                      onChange={(name) =>
                        landingSpotField.handleChange(
                          Option.some(
                            LandingSpotField.cases.New.make({ ...newLandingSpot.value, name }),
                          ),
                        )
                      }
                    />
                  )}
                  {Option.isSome(existingLandingSpot) && (
                    <FieldDescription>Lands on {existingLandingSpot.value.name}.</FieldDescription>
                  )}
                  {Option.isNone(newLandingSpot) && invalidOf(landingSpotMeta) && (
                    <FieldError errors={landingSpotMeta.errors} />
                  )}
                  {invalidOf(throwMeta) && <FieldError errors={throwMeta.errors} />}
                </>
              );
            }}
          </form.Field>
        )}
      </form.Field>
    </FieldSet>
  );
}
