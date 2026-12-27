import type { ViewedRadar } from "./viewed-radar";

import { Data, Option, pipe } from "effect";
import { useEffect, useMemo, useState } from "react";

import { cachedImageSize, loadImageSize } from "@/features/media/preload-media";
import { radarSpaceOf, type RadarSpace } from "./radar-space";

export type RadarImage = Data.TaggedEnum<{
  Loading: {};
  Ready: { readonly space: RadarSpace };
  Failed: { readonly retry: () => void };
}>;
export const RadarImage = Data.taggedEnum<RadarImage>();

export function useRadarImage(radar: Option.Option<ViewedRadar>): RadarImage {
  const url = Option.isSome(radar) ? radar.value.imageUrl : undefined;
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ url: string; image: RadarImage }>();
  const cachedImage = useMemo(
    () =>
      pipe(
        Option.fromNullishOr(url),
        Option.flatMap(cachedImageSize),
        Option.map((size) => RadarImage.Ready({ space: radarSpaceOf(size) })),
      ),
    [url],
  );

  useEffect(() => {
    if (url === undefined || Option.isSome(cachedImage)) {
      return;
    }

    const controller = new AbortController();
    const retry = () => setAttempt((current) => current + 1);
    void loadImageSize(url).then((imageSize) => {
      if (!controller.signal.aborted) {
        const image = Option.match(imageSize, {
          onNone: () => RadarImage.Failed({ retry }),
          onSome: (size) => RadarImage.Ready({ space: radarSpaceOf(size) }),
        });
        setSettled({ url, image });
      }
    });

    return () => {
      controller.abort();
      setSettled(undefined);
    };
  }, [url, cachedImage, attempt]);

  return Option.getOrElse(cachedImage, () =>
    settled !== undefined && settled.url === url ? settled.image : RadarImage.Loading(),
  );
}
