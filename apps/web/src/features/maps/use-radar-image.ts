import type { ViewedRadar } from "./viewed-radar";

import { Option, pipe, Schema } from "effect";
import { useEffect, useMemo, useState } from "react";

import { cachedImageSize, loadImageSize } from "@/features/media/preload-media";
import { RadarSpace, radarSpaceOf } from "./radar-space";

export const RadarImage = Schema.TaggedUnion({
  Loading: {},
  Ready: { space: RadarSpace },
  Failed: {},
});
export type RadarImage = typeof RadarImage.Type;

interface SettledImage {
  readonly url: string;
  readonly image: RadarImage;
}

const readyOf = (size: { readonly width: number; readonly height: number }) =>
  RadarImage.cases.Ready.make({ space: radarSpaceOf(size) });

export function useRadarImage(radar: Option.Option<ViewedRadar>) {
  const url = Option.getOrUndefined(Option.map(radar, ({ imageUrl }) => imageUrl));
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState(Option.none<SettledImage>());
  const cachedImage = useMemo(
    () => pipe(Option.fromNullishOr(url), Option.flatMap(cachedImageSize), Option.map(readyOf)),
    [url],
  );

  useEffect(() => {
    if (url === undefined || Option.isSome(cachedImage)) {
      return;
    }

    const controller = new AbortController();
    void loadImageSize(url).then((imageSize) => {
      if (!controller.signal.aborted) {
        const image: RadarImage = Option.match(imageSize, {
          onNone: () => RadarImage.cases.Failed.make({}),
          onSome: readyOf,
        });
        setSettled(Option.some({ url, image }));
      }
    });

    return () => {
      controller.abort();
      setSettled(Option.none());
    };
  }, [url, cachedImage, attempt]);

  const image = pipe(
    cachedImage,
    Option.orElse(() =>
      pipe(
        settled,
        Option.filter((loaded) => loaded.url === url),
        Option.map((loaded) => loaded.image),
      ),
    ),
    Option.getOrElse((): RadarImage => RadarImage.cases.Loading.make({})),
  );

  return { image, retry: () => setAttempt((current) => current + 1) };
}
