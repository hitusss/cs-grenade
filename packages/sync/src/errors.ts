import { Effect, Schema } from "effect";

export class SyncOperationError extends Schema.TaggedError<
  SyncOperationError,
  { readonly brand: unique symbol }
>()("SyncOperationError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {}

export const query = <A>(operation: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new SyncOperationError({ operation, cause }),
  });

export class MutationRejected extends Schema.TaggedError<
  MutationRejected,
  { readonly brand: unique symbol }
>()("MutationRejected", {
  message: Schema.String,
}) {}

export const reject = (message: string): never => {
  throw new MutationRejected({ message });
};
