import type { InviteId, InviteSecretHash } from "@cs-grenade/contracts/invites";
import type { Transaction } from "@rocicorp/zero";
import type { SyncSchema } from "../schema.ts";

import { operation } from "../database.ts";

interface NewInvite {
  readonly id: InviteId;
  readonly secretHash: InviteSecretHash;
  readonly createdById: string;
  readonly expiresAt: number | null;
  readonly createdAt: number;
}

const insertInviteSql = `
  insert into invite (id, secret_hash, created_by_id, expires_at, created_at)
  values (
    $1, $2, $3,
    to_timestamp($4::float8 / 1000),
    to_timestamp($5::float8 / 1000) at time zone 'UTC'
  )`;

// Zero's insert writes only columns in its schema, and every column there syncs to Members:
// @rocicorp/zero/out/zero-server/src/custom.js
export const storeInvite = (tx: Transaction<SyncSchema>, { secretHash, ...invite }: NewInvite) =>
  operation("Invites.insert", async () => {
    if (tx.location === "server") {
      const { id, createdById, expiresAt, createdAt } = invite;
      const values = [id, secretHash, createdById, expiresAt, createdAt];
      await tx.dbTransaction.query(insertInviteSql, values);
    } else {
      await tx.mutate.invite.insert(invite);
    }
  });
