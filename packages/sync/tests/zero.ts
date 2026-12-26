import type { ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../src/schema.ts";

import { InputValidationError } from "@rocicorp/zero";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { Data, Effect, Predicate, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";
import { migratedPGlite } from "@cs-grenade/db/testing";

import { MutationRejected, SyncOperationError } from "../src/errors.ts";
import { runMutation } from "../src/run-mutation.ts";
import { schema } from "../src/schema.ts";
import { makeMediaFixtures } from "./media.ts";

export interface Request {
  readonly mutator: { readonly mutatorName: string };
  readonly args: ReadonlyJSONValue | undefined;
}

export class TransactionAborted extends Data.TaggedError("TransactionAborted") {}

class TransactionFailed extends Schema.TaggedError<
  TransactionFailed,
  { readonly brand: unique symbol }
>()("TransactionFailed", { cause: Schema.Defect(), mutatorName: Schema.String }) {
  override get message() {
    const reason = Predicate.isError(this.cause) ? this.cause.message : "unknown cause";
    return `The ${this.mutatorName} test transaction failed: ${reason}. Inspect the transaction cause.`;
  }
}

export const makeZero = () => {
  const client = migratedPGlite();
  const media = makeMediaFixtures(client);
  const database = drizzle({ client, relations });
  const zql = zeroDrizzle(schema, database);

  const runTransaction = Effect.fnUntraced(function* (
    userID: string,
    {
      request,
      afterMutation,
    }: {
      readonly request: Request;
      readonly afterMutation?: (tx: Transaction<SyncSchema>) => Promise<void>;
    },
  ) {
    yield* Effect.promise(() => media.uploadAs(userID));
    const context = yield* Effect.context();
    const run = Effect.runPromiseWith(context);
    yield* Effect.tryPromise({
      try: (signal) =>
        zql.transaction(async (tx) => {
          await run(
            runMutation(tx, {
              userID: UserId.make(userID),
              name: request.mutator.mutatorName,
              args: request.args,
            }),
            { signal },
          );
          await afterMutation?.(tx);
        }),
      catch: (cause) =>
        cause instanceof MutationRejected ||
        cause instanceof SyncOperationError ||
        cause instanceof InputValidationError ||
        cause instanceof TransactionAborted
          ? cause
          : new TransactionFailed({ cause, mutatorName: request.mutator.mutatorName }),
    });
  });

  const mutateAs = (userID: string, request: Request) => runTransaction(userID, { request });

  const rejectionOf = (userID: string, request: Request) =>
    Effect.match(mutateAs(userID, request), {
      onSuccess: () => undefined,
      onFailure: (error) => (error instanceof MutationRejected ? error.reason : error.message),
    });

  const mutate = (request: Request) => mutateAs("owner", request);

  return { ...media, runTransaction, client, zql, mutateAs, mutate, rejectionOf };
};
