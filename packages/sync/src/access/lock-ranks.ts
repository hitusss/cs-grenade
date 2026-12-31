import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { Effect } from "effect";

import { instanceId } from "@cs-grenade/contracts/access";

import { operation } from "../database.ts";

const lockRanksSql = "select id from instance where id = $1 for no key update";

export const lockRanks = (tx: Transaction<SyncSchema>) =>
  tx.location === "server"
    ? operation("Access.lockRanks", () => tx.dbTransaction.query(lockRanksSql, [instanceId]))
    : Effect.void;
