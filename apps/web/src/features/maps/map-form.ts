import type { RadarDraft } from "@cs-grenade/contracts/maps";
import type { MediaId } from "@cs-grenade/contracts/media";
import type { Map, Radar } from "@cs-grenade/sync";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

import {
  maxMapNameLength,
  maxRadarNameLength,
  maxRadarsPerMap,
  RadarId,
} from "@cs-grenade/contracts/maps";

import { MediaChoice, mediaIdOf } from "@/features/media/media-choice";

const chosen = (message: string) =>
  Schema.NullOr(Schema.toType(MediaChoice)).pipe(
    Schema.refine((image): image is MediaChoice => image !== null, { message }),
  );

const nameOf = (what: string, maxLength: number) =>
  Schema.String.check(
    Schema.makeFilter((name: string) => name.trim().length > 0 || `Enter a name for the ${what}.`),
    Schema.makeFilter(
      (name: string) => name.trim().length <= maxLength || `Use at most ${maxLength} characters.`,
    ),
  );

const RadarFields = Schema.Struct({
  id: RadarId,
  name: nameOf("Radar", maxRadarNameLength),
  image: chosen("Choose the Radar's image."),
});
export type RadarFields = typeof RadarFields.Encoded;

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
export type MapFields = typeof MapFields.Encoded;

export const newRadar = (name: string): RadarFields => ({
  id: RadarId.make(crypto.randomUUID()),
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

export interface SavedMap {
  readonly name: string;
  readonly logoMediaId: MediaId;
  readonly radars: ReadonlyArray<RadarDraft>;
}

export const saveMap = Effect.fn("Maps.save")(function* (
  fields: MapFields,
  submit: (map: SavedMap) => Mutation,
) {
  const map = yield* Schema.decodeEffect(MapFields)(fields);
  const [logoMediaId, radars] = yield* Effect.all(
    [
      mediaIdOf(map.logo, "mapLogo"),
      Effect.forEach(
        map.radars,
        (radar) =>
          Effect.map(mediaIdOf(radar.image, "radar"), (imageMediaId) => ({
            id: radar.id,
            name: radar.name.trim(),
            imageMediaId,
          })),
        { concurrency: 2 },
      ),
    ],
    { concurrency: 2 },
  );
  yield* submit({ name: map.name.trim(), logoMediaId, radars });
});
