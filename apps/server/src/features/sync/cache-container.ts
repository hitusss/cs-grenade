/// <reference types="@cloudflare/workers-types" />

import { Effect, Option, Schedule, String } from "effect";

import { zeroCache } from "./telemetry-names.ts";
import { ZeroCacheError, ZeroCacheFailure } from "./zero-cache-errors.ts";

const zeroPort = 4848;
const idleTimeoutMillis = 15 * 60_000;

export interface CacheContainer extends Pick<
  Container,
  "images" | "running" | "start" | "destroy" | "setInactivityTimeout"
> {
  inspect(): Promise<ContainerInfo | null>;
  getTcpPort(port: number): Pick<Fetcher, "fetch">;
}

export const isRunning = (container: CacheContainer) =>
  Effect.try({
    try: () => container.running,
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  });

export const getImage = (container: CacheContainer) =>
  Effect.try({
    try: () => Option.fromNullishOr(container.images["ZeroImage"]),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.fail(new ZeroCacheError({ reason: ZeroCacheFailure.cases.ImageMissing.make({}) })),
        onSome: Effect.succeed,
      }),
    ),
  );

export const inspectStarted = (container: CacheContainer) =>
  Effect.tryPromise({
    try: () => container.inspect(),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.InspectionFailed.make({ cause }) }),
  }).pipe(
    Effect.map((info) =>
      // Cloudflare reports an empty image while the container is starting.
      // https://developers.cloudflare.com/containers/api/durable-object-container/#inspect
      Option.filter(Option.fromNullishOr(info), ({ image }) => String.isNonEmpty(image)),
    ),
  );

export const getPort = (container: CacheContainer) =>
  Effect.try({
    try: () => container.getTcpPort(zeroPort),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.PortUnavailable.make({ cause }) }),
  });

export const setIdleTimeout = (container: CacheContainer) =>
  Effect.tryPromise({
    try: () => container.setInactivityTimeout(idleTimeoutMillis),
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.IdleTimeoutFailed.make({ cause }) }),
  });

// The container counts as running before zero-cache opens its port.
// https://developers.cloudflare.com/containers/api/durable-object-container/#running
export const waitUntilListening = Effect.fn(zeroCache.operations.probe)(function* (
  container: CacheContainer,
) {
  const port = yield* getPort(container);
  yield* Effect.tryPromise({
    try: async (signal) => {
      const response = await port.fetch("http://zero-cache/", { signal });
      await response.body?.cancel();
    },
    catch: (cause) =>
      new ZeroCacheError({ reason: ZeroCacheFailure.cases.ProbeFailed.make({ cause }) }),
  }).pipe(Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 599 }));
});
