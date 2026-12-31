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

const chosen = (message: string) =>
  Schema.Option(Schema.toType(MediaChoice)).pipe(Schema.refine(Option.isSome, { message }));

const checkedName = (check: (name: string) => true | string) =>
  Schema.String.check(Schema.makeFilter(check));

const RadarFields = Schema.Struct({
  id: RadarId,
  name: checkedName(checkName("Radar", { schema: RadarName, maxLength: maxRadarNameLength })),
  image: chosen("The Radar has no image. Choose an image."),
});
export type RadarFields = typeof RadarFields.Encoded;

export const MapFields = Schema.Struct({
  name: checkedName(checkName("Map", { schema: MapName, maxLength: maxMapNameLength })),
  logo: chosen("The Map has no logo. Choose a logo."),
  radars: Schema.mutable(Schema.Array(RadarFields)).check(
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
export type MapFields = typeof MapFields.Encoded;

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
