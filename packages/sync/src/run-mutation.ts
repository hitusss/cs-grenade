import type { UserId } from "@cs-grenade/contracts/auth";
import type { Mutator, ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { SyncContext } from "./context.ts";
import type { SyncSchema } from "./schema.ts";

import { InputValidationError, mustGetMutator } from "@rocicorp/zero";
import { Effect } from "effect";

import { dependsOnRanks } from "./access/depends-on-ranks.ts";
import { loadAccess } from "./access/load-access.ts";
import { lockRanks } from "./access/lock-ranks.ts";
import { MutationRejected, SyncOperationError } from "./errors.ts";
import { mutators } from "./mutators.ts";
import { syncOperation } from "./telemetry-names.ts";

export const runMutationWithFreshAccess = Effect.fn(
  syncOperation("Sync.runMutationWithFreshAccess"),
)(function* (
  tx: Transaction<SyncSchema>,
  {
    userId,
    name,
    args,
  }: {
    readonly userId: UserId;
    readonly name: string;
    readonly args: ReadonlyJSONValue | undefined;
  },
) {
  const mutator: Mutator<ReadonlyJSONValue | undefined, SyncSchema, SyncContext> =
    yield* Effect.try({
      try: () => mustGetMutator(mutators, name),
      catch: (cause) =>
        new SyncOperationError({ operation: syncOperation("Sync.lookupMutation"), cause }),
    });

  if (dependsOnRanks(mutator.mutatorName)) {
    yield* lockRanks(tx);
  }

  const access = yield* loadAccess(tx, userId);
  const effectContext = yield* Effect.context();
  yield* Effect.tryPromise({
    try: (signal) =>
      mutator.fn({ args, tx, ctx: { location: "server", userId, access, effectContext, signal } }),
    catch: (cause) =>
      cause instanceof InputValidationError ||
      cause instanceof MutationRejected ||
      cause instanceof SyncOperationError
        ? cause
        : new SyncOperationError({ operation: syncOperation("Sync.applyMutation"), cause }),
  });
});
