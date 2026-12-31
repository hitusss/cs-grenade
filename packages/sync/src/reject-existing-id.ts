import type { Query, Transaction } from "@rocicorp/zero";
import type { Rejection } from "./rejection.ts";
import type { SyncSchema, TableName } from "./schema.ts";

import { Array, Effect, Schema } from "effect";

import { query } from "./database.ts";
import { syncOperation } from "./telemetry-names.ts";

const ExistingRows = Schema.Array(Schema.Struct({ id: Schema.String }));

// Zero's server-side insert is `INSERT ... ON CONFLICT (pk) DO NOTHING`
// (see @rocicorp/zero/out/zero-server/src/custom.js), so inserting an id that exists
// keeps the other row and lets the rest of the mutation attach things to it.
export const rejectExistingId = Effect.fn(syncOperation("Sync.rejectExistingId"))(function* <
  TTable extends TableName,
  TReturn,
>(
  tx: Transaction<SyncSchema>,
  {
    lookup,
    onConflict,
  }: { readonly lookup: Query<TTable, SyncSchema, TReturn>; readonly onConflict: Rejection },
) {
  const existing = yield* query("Sync.existingId", {
    schema: ExistingRows,
    run: () => tx.run(lookup),
  });
  if (Array.isReadonlyArrayNonEmpty(existing)) {
    return yield* Effect.fail(onConflict);
  }
});
