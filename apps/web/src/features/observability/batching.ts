import { Effect, FiberHandle, FiberSet, Queue } from "effect";

import { maxBrowserEvents, type BrowserEvent } from "@cs-grenade/contracts/observability";

export const makeBrowserBatcher = Effect.fnUntraced(function* <E>(
  send: (events: ReadonlyArray<BrowserEvent>) => Effect.Effect<void, E>,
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
    if (events.length > 0) yield* send(events).pipe(Effect.ignore);
  });
  const flush = () => {
    deliver(drain);
  };
  const delayed = Effect.sync(flush).pipe(Effect.delay("10 seconds"));
  const record = (event: BrowserEvent) => {
    if (Queue.offerUnsafe(pending, event) && Queue.sizeUnsafe(pending) === 1) schedule(delayed);
  };
  return { record, flush, awaitDelivery: FiberSet.awaitEmpty(deliveries) };
});
