import type { MapDraft } from "@cs-grenade/contracts/maps";
import type { MapFields } from "./map-form";
import type { Mutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

import { mediaIdOf } from "@/features/media/upload-media";
import { ValidMapFields } from "./map-form";

export const saveMap = Effect.fn("Maps.save")(function* (
  fields: MapFields,
  submit: (map: MapDraft) => Mutation,
) {
  const map = yield* Schema.decodeEffect(ValidMapFields)(fields);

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
