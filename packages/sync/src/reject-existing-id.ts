import type { Query, Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "./schema.ts";

import { Effect } from "effect";

import { operation, reject } from "./errors.ts";
import { syncOperation } from "./telemetry-names.ts";

type Table = Extract<keyof SyncSchema["tables"], string>;

// Zero's server-side insert is `INSERT ... ON CONFLICT (pk) DO NOTHING`
// (see @rocicorp/zero/out/zero-server/src/custom.js), so inserting an id that exists
// keeps the other row and lets the rest of the mutation attach things to it.
export const rejectExistingId = Effect.fn(syncOperation("Sync.rejectExistingId"))(function* <
  TTable extends Table,
  TReturn,
>(tx: Transaction<SyncSchema>, existing: Query<TTable, SyncSchema, TReturn>, message: string) {
  const found: unknown = yield* operation("Sync.existingId", () => tx.run(existing));
  if (Array.isArray(found) ? found.length > 0 : found !== undefined) return yield* reject(message);
});
