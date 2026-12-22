import type { Radar } from "@cs-grenade/sync";

import { Array, Option, pipe } from "effect";

import { mediaUrl } from "@cs-grenade/contracts/media";

export interface ViewedRadar {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;
}

export const viewedRadarOf = (radar: Pick<Radar, "id" | "name" | "imageMediaId">): ViewedRadar => ({
  id: radar.id,
  name: radar.name,
  imageUrl: mediaUrl(radar.imageMediaId),
});

export type RadarsUpperFloorFirst = ReadonlyArray<ViewedRadar>;

export const radarForView = (radars: RadarsUpperFloorFirst, id?: string) =>
  pipe(
    radars,
    Array.findFirst((radar) => radar.id === id),
    Option.orElse(() => Array.head(radars)),
  );
