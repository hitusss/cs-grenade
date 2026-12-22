import { Clock, Effect, Option, Schedule } from "effect";
import { useEffect, useState } from "react";

export function useNow(): Option.Option<number> {
  const [now, setNow] = useState<Option.Option<number>>(Option.none());
  useEffect(() => {
    const updateTime = Clock.currentTimeMillis.pipe(
      Effect.map((millis) => setNow(Option.some(millis))),
      Effect.repeat(Schedule.spaced("1 minute")),
    );
    const controller = new AbortController();
    Effect.runFork(updateTime, { signal: controller.signal });

    return () => controller.abort();
  }, []);

  return now;
}
