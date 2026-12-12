import type { MediaKind } from "@cs-grenade/contracts/media";
import type { Map, Radar } from "@cs-grenade/sync";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { maxMapNameLength, maxRadarNameLength, maxRadarsPerMap } from "@cs-grenade/contracts/maps";

import { MediaChoice, mediaIdOf } from "@/features/media/media-choice";

const chosen = (message: string) =>
  Schema.NullOr(MediaChoice).check(
    Schema.makeFilter((image: MediaChoice | null) => image !== null || message),
  );

const nameOf = (what: string, maxLength: number) =>
  Schema.String.check(
    Schema.makeFilter((name: string) => name.trim().length > 0 || `Enter a name for the ${what}.`),
    Schema.makeFilter(
      (name: string) => name.trim().length <= maxLength || `Use at most ${maxLength} characters.`,
    ),
  );

const RadarFields = Schema.Struct({
  id: Schema.String,
  name: nameOf("Radar", maxRadarNameLength),
  image: chosen("Choose the Radar's image."),
});
export type RadarFields = typeof RadarFields.Type;

export const MapFields = Schema.Struct({
  name: nameOf("Map", maxMapNameLength),
  logo: chosen("Choose a logo."),
  radars: Schema.mutable(Schema.Array(RadarFields)).check(
    Schema.makeFilter((radars: ReadonlyArray<RadarFields>) => radars.length > 0 || "Add a Radar."),
    Schema.makeFilter(
      (radars: ReadonlyArray<RadarFields>) =>
        radars.length <= maxRadarsPerMap || `A Map has at most ${maxRadarsPerMap} Radars.`,
    ),
    Schema.makeFilter((radars: ReadonlyArray<RadarFields>) => {
      const names = radars.map((radar) => radar.name.trim().toLocaleLowerCase());
      return new Set(names).size === names.length || "Give each Radar a different name.";
    }),
  ),
});
export type MapFields = typeof MapFields.Type;

export const newRadar = (name: string): RadarFields => ({
  id: crypto.randomUUID(),
  name,
  image: null,
});

export const emptyMapFields = (): MapFields => ({
  name: "",
  logo: null,
  radars: [newRadar("Main")],
});

export const mapFieldsOf = (map: Map & { readonly radars: ReadonlyArray<Radar> }): MapFields => ({
  name: map.name,
  logo: { _tag: "Stored", mediaId: map.logoMediaId },
  radars: map.radars.map((radar) => ({
    id: radar.id,
    name: radar.name,
    image: { _tag: "Stored", mediaId: radar.imageMediaId },
  })),
});

/** A Map's logo and Radars are required, so the form can't be saved without them. */
const requiredMediaIdOf = (image: MediaChoice | null, kind: MediaKind) =>
  image === null
    ? Effect.die(new Error("The form was saved without an image"))
    : mediaIdOf(image, kind);

/** Uploads the images picked in the form, giving the Map as the mutators take it. */
export const uploadMapImages = Effect.fn("uploadMapImages")(function* (fields: MapFields) {
  const [logoMediaId, radars] = yield* Effect.all(
    [
      requiredMediaIdOf(fields.logo, "mapLogo"),
      Effect.forEach(
        fields.radars,
        (radar) =>
          Effect.map(requiredMediaIdOf(radar.image, "radar"), (imageMediaId) => ({
            id: radar.id,
            name: radar.name.trim(),
            imageMediaId,
          })),
        { concurrency: 2 },
      ),
    ],
    { concurrency: 2 },
  );
  return { name: fields.name.trim(), logoMediaId, radars };
});
