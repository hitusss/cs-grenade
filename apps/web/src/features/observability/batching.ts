import type { BrowserEvent } from "@cs-grenade/contracts/observability";

import { Array, Effect, FiberHandle, FiberSet, Queue } from "effect";

import { maxBrowserEvents } from "@cs-grenade/contracts/observability";

export const makeBrowserBatcher = Effect.fnUntraced(function* (
  send: (events: ReadonlyArray<BrowserEvent>) => Effect.Effect<void>,
) {
  const pending = yield* Effect.acquireRelease(
    Queue.dropping<BrowserEvent>(maxBrowserEvents),
    Queue.shutdown,
  );
  const schedule = yield* FiberHandle.makeRuntime<never>();
  const deliveries = yield* FiberSet.make();
  const deliver = yield* FiberSet.runtime(deliveries)();

  const drain = Effect.gen(function* () {
    const events = yield* Queue.clear(pending);
    if (Array.isReadonlyArrayNonEmpty(events)) {
      yield* send(events);
    }
  });
  const flush = () => {
    deliver(drain);
  };
  const delayed = Effect.delay(Effect.sync(flush), "10 seconds");
  const record = (event: BrowserEvent) => {
    if (Queue.offerUnsafe(pending, event) && Queue.sizeUnsafe(pending) === 1) {
      schedule(delayed);
    }
  };

  return { record, flush, awaitDelivery: FiberSet.awaitEmpty(deliveries) };
});
