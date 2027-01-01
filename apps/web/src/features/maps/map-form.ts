import type { Map, Radar } from "@cs-grenade/sync";

import { Array, Equal, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";

import {
  hasDistinctRadarNames,
  MapName,
  maxMapNameLength,
  maxRadarNameLength,
  maxRadarsPerMap,
  RadarId,
  RadarName,
} from "@cs-grenade/contracts/maps";

import { MediaChoice } from "@/features/media/media-choice";
import { checkName } from "@/lib/text-check";

const RadarFields = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  image: Schema.Option(Schema.toType(MediaChoice)),
});
export type RadarFields = typeof RadarFields.Type;

const MapFields = Schema.Struct({
  name: Schema.String,
  logo: Schema.Option(Schema.toType(MediaChoice)),
  radars: Schema.mutable(Schema.Array(RadarFields)),
});
export type MapFields = typeof MapFields.Type;

const fields = MapFields.fields;

const ValidRadarFields = Schema.Struct({
  id: RadarId,
  name: RadarFields.fields.name.check(
    Schema.makeFilter(checkName("Radar", { schema: RadarName, maxLength: maxRadarNameLength })),
  ),
  image: RadarFields.fields.image.pipe(
    Schema.refine(Option.isSome, { message: "The Radar has no image. Choose an image." }),
  ),
});

export const ValidMapFields = Schema.Struct({
  name: fields.name.check(
    Schema.makeFilter(checkName("Map", { schema: MapName, maxLength: maxMapNameLength })),
  ),
  logo: fields.logo.pipe(
    Schema.refine(Option.isSome, { message: "The Map has no logo. Choose a logo." }),
  ),
  radars: Schema.mutable(Schema.Array(ValidRadarFields)).check(
    Schema.makeFilter(
      (radars: ReadonlyArray<RadarFields>) =>
        Array.isReadonlyArrayNonEmpty(radars) || "The Map needs at least one Radar. Add a Radar.",
    ),
    Schema.makeFilter(
      (radars: ReadonlyArray<RadarFields>) =>
        radars.length <= maxRadarsPerMap ||
        `The Map exceeds the limit of ${maxRadarsPerMap} Radars. Remove the extra Radars.`,
    ),
    Schema.makeFilter(
      (radars: ReadonlyArray<RadarFields>) =>
        hasDistinctRadarNames(Array.map(radars, (radar) => ({ name: radar.name.trim() }))) ||
        "Multiple Radars have the same name. Give each Radar a different name.",
    ),
  ),
});

export const newRadar = (name: string): RadarFields => ({
  id: RadarId.make(SecureRandom.uuidV4Unsafe()),
  name,
  image: Option.none(),
});

export const emptyMapFields = (): MapFields => ({
  name: "",
  logo: Option.none(),
  radars: [newRadar("Main")],
});

export const replacesRadarImage = (initial: MapFields, radar: RadarFields): boolean =>
  Array.some(
    initial.radars,
    ({ id, image }) => id === radar.id && Option.isSome(image) && !Equal.equals(image, radar.image),
  );

export const mapFieldsOf = (map: Map & { readonly radars: ReadonlyArray<Radar> }): MapFields => ({
  name: map.name,
  logo: Option.some(MediaChoice.cases.Stored.make({ mediaId: map.logoMediaId })),
  radars: Array.map(map.radars, (radar) => ({
    id: radar.id,
    name: radar.name,
    image: Option.some(MediaChoice.cases.Stored.make({ mediaId: radar.imageMediaId })),
  })),
});
