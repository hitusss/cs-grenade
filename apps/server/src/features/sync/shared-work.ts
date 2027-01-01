import { Effect, Option, Tracer } from "effect";

export type RunShared = (work: Effect.Effect<void>) => void;

export const traceContinuation = Effect.map(
  Effect.serviceOption(Tracer.ParentSpan),
  (parent) =>
    <A, E, R>(work: Effect.Effect<A, E, R>) =>
      Option.match(parent, {
        onNone: () => work,
        onSome: (span) => Effect.withParentSpan(work, span),
      }),
);
