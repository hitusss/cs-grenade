import type { Query, Transaction } from "@rocicorp/zero";
import type { Rejection } from "./rejection.ts";
import type { SyncSchema } from "./schema.ts";

import { Array, Effect } from "effect";

import { operation } from "./database.ts";
import { syncOperation } from "./telemetry-names.ts";

type Table = Extract<keyof SyncSchema["tables"], string>;

// Zero's server-side insert is `INSERT ... ON CONFLICT (pk) DO NOTHING`
// (see @rocicorp/zero/out/zero-server/src/custom.js), so inserting an id that exists
// keeps the other row and lets the rest of the mutation attach things to it.
export const rejectExistingId = Effect.fn(syncOperation("Sync.rejectExistingId"))(function* <
  TTable extends Table,
  TReturn,
>(
  tx: Transaction<SyncSchema>,
  {
    lookup,
    onConflict,
  }: { readonly lookup: Query<TTable, SyncSchema, TReturn>; readonly onConflict: Rejection },
) {
  const found: unknown = yield* operation("Sync.existingId", () => tx.run(lookup));
  const exists = globalThis.Array.isArray(found)
    ? Array.isReadonlyArrayNonEmpty(found)
    : found !== undefined;

  if (exists) {
    return yield* Effect.fail(onConflict);
  }
});
