import { dropAllDatabases } from "@rocicorp/zero";
import { Array, Effect, Schema } from "effect";

class SyncedDataNotRemoved extends Schema.TaggedError<
  SyncedDataNotRemoved,
  { readonly brand: unique symbol }
>()("SyncedDataNotRemoved", { cause: Schema.Defect() }) {}

export const removeSyncedData = Effect.gen(function* () {
  const { errors } = yield* Effect.tryPromise({
    try: () => dropAllDatabases({ logLevel: "error" }),
    catch: (cause) => new SyncedDataNotRemoved({ cause }),
  });
  if (Array.isReadonlyArrayNonEmpty(errors)) {
    return yield* new SyncedDataNotRemoved({ cause: errors });
  }
});
