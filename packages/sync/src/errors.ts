import { Effect, Schema } from "effect";

export class SyncOperationError extends Schema.TaggedError<
  SyncOperationError,
  { readonly brand: unique symbol }
>()("SyncOperationError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {}

export const operation = <A>(name: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new SyncOperationError({ operation: name, cause }),
  }).pipe(Effect.withSpan(name));

export const query = Effect.fn("Sync.query")(function* <A>(
  name: string,
  schema: Schema.Decoder<A>,
  run: () => Promise<unknown>,
) {
  const rows = yield* operation(name, run);
  return yield* Schema.decodeUnknownEffect(schema)(rows).pipe(
    Effect.mapError((cause) => new SyncOperationError({ operation: name, cause })),
  );
});

export class MutationRejected extends Schema.TaggedError<
  MutationRejected,
  { readonly brand: unique symbol }
>()("MutationRejected", {
  message: Schema.String,
}) {}

export const reject = (message: string) => Effect.fail(new MutationRejected({ message }));
