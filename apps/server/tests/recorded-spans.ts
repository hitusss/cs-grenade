import { Effect, Tracer } from "effect";

export const withRecordedSpans = <A, E, R>(
  test: (spans: ReadonlyArray<Tracer.Span>) => Effect.Effect<A, E, R>,
) =>
  Effect.suspend(() => {
    const spans: Tracer.Span[] = [];
    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);
        spans.push(span);

        return span;
      },
    });

    return Effect.withTracer(test(spans), tracer);
  });
