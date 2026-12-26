import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect } from "effect";

import { operation } from "../database.ts";

const lockRanksSql = "select id from instance where id = 'instance' for no key update";

export const lockRanks = (tx: Transaction<SyncSchema>) =>
  tx.location === "server"
    ? operation("Access.lockRanks", () => tx.dbTransaction.query(lockRanksSql, []))
    : Effect.void;
