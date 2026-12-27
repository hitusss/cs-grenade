import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "./schema.ts";

import { Effect } from "effect";

import { operation } from "./database.ts";

const lockRowSql = {
  media: "select id from media where id = $1 for no key update",
  grenadeLineup: "select id from grenade_lineup where id = $1 for update",
  landingSpot: "select id from landing_spot where id = $1 for update",
  map: "select id from map where id = $1 for update",
  radar: "select id from radar where id = $1 for update",
};

export const lockRow = (
  tx: Transaction<SyncSchema>,
  { table, id }: { readonly table: keyof typeof lockRowSql; readonly id: string },
) =>
  tx.location === "server"
    ? operation("Sync.lockRow", () => tx.dbTransaction.query(lockRowSql[table], [id]))
    : Effect.void;
