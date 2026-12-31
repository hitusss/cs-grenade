import type { RadarDraft } from "@cs-grenade/contracts/maps";
import type { MediaId } from "@cs-grenade/contracts/media";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

import { mediaIdOf } from "@/features/media/upload-media";
import { MapFields } from "./map-form";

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
      mediaIdOf(map.logo.value, "mapLogo"),
      Effect.forEach(
        map.radars,
        (radar) =>
          Effect.map(mediaIdOf(radar.image.value, "radar"), (imageMediaId) => ({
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
