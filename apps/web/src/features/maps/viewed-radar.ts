import type { Radar } from "@cs-grenade/sync";

import { Array, Option, pipe } from "effect";

import { mediaUrlOf } from "@cs-grenade/contracts/media";

export interface ViewedRadar {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;
}

export const viewedRadarOf = (radar: Pick<Radar, "id" | "name" | "imageMediaId">): ViewedRadar => ({
  id: radar.id,
  name: radar.name,
  imageUrl: mediaUrlOf(radar.imageMediaId),
});

export type RadarsUppermostFirst = ReadonlyArray<ViewedRadar>;

export const formatRadarName = (
  radars: ReadonlyArray<{ readonly id: string; readonly name: string }>,
  id: string,
): string =>
  pipe(
    radars,
    Array.findFirst((radar) => radar.id === id),
    Option.match({ onNone: () => "another Radar", onSome: ({ name }) => name }),
  );

export const shownRadarOf = (radars: RadarsUppermostFirst, id?: string) =>
  pipe(
    radars,
    Array.findFirst((radar) => radar.id === id),
    Option.orElse(() => Array.head(radars)),
  );
