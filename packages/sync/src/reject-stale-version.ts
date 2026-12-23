import type { Transaction } from "@rocicorp/zero";
import type { Rejection } from "./rejection.ts";
import type { SyncSchema } from "./schema.ts";

import { Array, Effect, Schema } from "effect";

import { query } from "./database.ts";
import { syncOperation } from "./telemetry-names.ts";

const lockVersionSql = {
  grenadeLineup: "select version from grenade_lineup where id = $1 for no key update",
  map: "select version from map where id = $1 for no key update",
  tactic: "select version from tactic where id = $1 for no key update",
};

const LockedVersions = Schema.Array(Schema.Struct({ version: Schema.Int }));

export const rejectStaleVersion = Effect.fn(syncOperation("Sync.rejectStaleVersion"))(function* (
  tx: Transaction<SyncSchema>,
  {
    table,
    id,
    currentVersion,
    expectedVersion,
    onStale,
  }: {
    readonly table: keyof typeof lockVersionSql;
    readonly id: string;
    readonly currentVersion: number;
    readonly expectedVersion: number;
    readonly onStale: Rejection;
  },
) {
  if (currentVersion !== expectedVersion) {
    return yield* Effect.fail(onStale);
  }

  if (tx.location !== "server") {
    return;
  }

  const locked = yield* query("Sync.lockVersion", {
    schema: LockedVersions,
    run: async () => Array.fromIterable(await tx.dbTransaction.query(lockVersionSql[table], [id])),
  });
  if (!Array.some(locked, ({ version }) => version === expectedVersion)) {
    return yield* Effect.fail(onStale);
  }
});
