import type { OperationName } from "@cs-grenade/observability/operation-name";
import type { ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { SyncContext } from "./context.ts";
import type { SyncOperationError } from "./errors.ts";
import type { Rejection } from "./rejection.ts";
import type { SyncSchema } from "./schema.ts";

import { defineMutatorWithType, defineQueryWithType } from "@rocicorp/zero";
import { Effect, Schema } from "effect";

import { MutationRejected } from "./errors.ts";

export const defineQuery = defineQueryWithType<SyncSchema, SyncContext>();
const defineMutator = defineMutatorWithType<SyncSchema, SyncContext>();

interface Mutation<A> {
  readonly tx: Transaction<SyncSchema>;
  readonly ctx: SyncContext;
  readonly args: A;
}

export const defineWorkflow = <A extends ReadonlyJSONValue, I extends ReadonlyJSONValue>(
  name: OperationName,
  {
    schema,
    body,
  }: {
    readonly schema: Schema.Codec<A, I>;
    readonly body: (
      mutation: Mutation<A>,
    ) => Effect.fn.Return<void, Rejection | SyncOperationError>;
  },
) => {
  const workflow = Effect.fn(name)(body);

  return defineMutator(Schema.toStandardSchemaV1(schema), (mutation) => {
    const { ctx } = mutation;
    const program = Effect.catchTag(
      workflow(mutation),
      "SyncOperationError",
      Effect.fail,
      (reason) => Effect.fail(new MutationRejected({ reason })),
    );
    if (ctx.location === "server" && ctx.effectContext !== undefined) {
      return Effect.runPromiseWith(ctx.effectContext)(program, { signal: ctx.signal });
    } else {
      return Effect.runPromise(program);
    }
  });
};
