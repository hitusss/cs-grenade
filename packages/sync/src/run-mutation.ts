import type { Mutator, ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { SyncContext } from "./context.ts";
import type { SyncSchema } from "./schema.ts";

import { InputValidationError, mustGetMutator } from "@rocicorp/zero";
import * as Effect from "effect/Effect";

import { loadAccess } from "./access/load.ts";
import { MutationRejected, SyncOperationError } from "./errors.ts";
import { mutators } from "./mutators.ts";

export const runMutationWithFreshAccess = Effect.fn("Sync.runMutationWithFreshAccess")(function* (
  tx: Transaction<SyncSchema>,
  userID: string,
  name: string,
  args: ReadonlyJSONValue | undefined,
) {
  const mutator: Mutator<ReadonlyJSONValue | undefined, SyncSchema, SyncContext> =
    yield* Effect.try({
      try: () => mustGetMutator(mutators, name),
      catch: (cause) => new SyncOperationError({ operation: "Sync.lookupMutation", cause }),
    });
  const access = yield* loadAccess(tx, userID);
  yield* Effect.tryPromise({
    try: () => mutator.fn({ args, tx, ctx: { location: "server", userID, access } }),
    catch: (cause) =>
      cause instanceof InputValidationError ||
      cause instanceof MutationRejected ||
      cause instanceof SyncOperationError
        ? cause
        : new SyncOperationError({ operation: "Sync.applyMutation", cause }),
  });
});
