import type { OperationName } from "@cs-grenade/observability/operation-name";

import { Effect, Schema } from "effect";

import { runStatement } from "@cs-grenade/observability/dependency";

import { SyncOperationError } from "./errors.ts";

export const operation = <A>(name: OperationName, run: () => Promise<A>) =>
  runStatement(name, {
    run,
    onError: (cause) => new SyncOperationError({ operation: name, cause }),
  });

export const query = Effect.fnUntraced(function* <A>(
  name: OperationName,
  { schema, run }: { readonly schema: Schema.Decoder<A>; readonly run: () => Promise<unknown> },
) {
  const rows = yield* operation(name, run);

  return yield* Effect.mapError(
    Schema.decodeUnknownEffect(schema)(rows),
    (cause) => new SyncOperationError({ operation: name, cause }),
  );
});
