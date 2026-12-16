import type { ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { SyncContext } from "./context.ts";
import type { MutationRejected, SyncOperationError } from "./errors.ts";
import type { SyncSchema } from "./schema.ts";
import type { SyncOperation } from "./telemetry-names.ts";

import { defineMutatorWithType, defineQueryWithType } from "@rocicorp/zero";
import { Effect, Schema } from "effect";

export const defineQuery = defineQueryWithType<SyncSchema, SyncContext>();
export const defineMutator = defineMutatorWithType<SyncSchema, SyncContext>();

interface Mutation<A> {
  readonly tx: Transaction<SyncSchema>;
  readonly ctx: SyncContext;
  readonly args: A;
}

export const defineWorkflow = <A extends ReadonlyJSONValue, I extends ReadonlyJSONValue>(
  name: SyncOperation,
  schema: Schema.Codec<A, I>,
  body: (mutation: Mutation<A>) => Effect.fn.Return<void, MutationRejected | SyncOperationError>,
) => {
  const workflow = Effect.fn(name)(body);
  return defineMutator(Schema.toStandardSchemaV1(schema), (mutation) => {
    const { ctx } = mutation;
    const program = workflow(mutation);
    if (ctx.location === "server" && ctx.effectContext !== undefined) {
      return Effect.runPromiseWith(ctx.effectContext)(program, { signal: ctx.signal });
    }
    return Effect.runPromise(program);
  });
};
