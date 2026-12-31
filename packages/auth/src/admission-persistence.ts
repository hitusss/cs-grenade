import type { UserId } from "@cs-grenade/contracts/auth";
import type { InviteSecret } from "@cs-grenade/contracts/invites";
import type { Database } from "@cs-grenade/db";
import type { UsableInvite } from "@cs-grenade/sync";
import type { AuthTransaction } from "./auth-transaction.ts";

import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import {
  everyoneRoleId,
  everyoneRoleName,
  everyoneRoleRank,
  instanceId,
} from "@cs-grenade/contracts/access";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema/access";

import { admissionQuery } from "./admission-query.ts";
import { findInviteBySecret } from "./find-invite-by-secret.ts";
import { authOperation } from "./telemetry-names.ts";

export type AdmissionDatabase = Database["Service"] | AuthTransaction;

export const hasOwner = Effect.fn(authOperation("AdmissionReader.hasOwner"))(function* (
  db: AdmissionDatabase,
) {
  const rows = yield* admissionQuery("AdmissionReader.lookupOwner", () =>
    db.select({ id: instance.id }).from(instance).limit(1),
  );

  return Array.isArrayNonEmpty(rows);
});

export const findInvite = Effect.fn(authOperation("AdmissionReader.findInvite"))(function* (
  db: AdmissionDatabase,
  { secret, now }: { readonly secret: InviteSecret; readonly now: number },
) {
  yield* admissionQuery("AdmissionReader.lockRanks", () =>
    db.select({ id: instance.id }).from(instance).for("share"),
  );

  return yield* findInviteBySecret(db, { secret, now });
});

export const claimOwnership = Effect.fn(authOperation("AdmissionWriter.claimOwnership"))(function* (
  tx: AuthTransaction,
  userId: UserId,
) {
  const claimed = yield* admissionQuery("AdmissionWriter.insertOwner", () =>
    tx
      .insert(instance)
      .values({ id: instanceId, ownerId: userId })
      .onConflictDoNothing()
      .returning({ id: instance.id }),
  );
  if (Array.isArrayEmpty(claimed)) {
    return false;
  }

  yield* admissionQuery("AdmissionWriter.createEveryone", () =>
    tx
      .insert(role)
      .values({ id: everyoneRoleId, name: everyoneRoleName, rank: everyoneRoleRank })
      .onConflictDoNothing(),
  );

  return true;
});

export const consumeInvite = Effect.fn(authOperation("AdmissionWriter.consumeInvite"))(function* (
  tx: AuthTransaction,
  { userId, usable }: { readonly userId: UserId; readonly usable: UsableInvite },
) {
  const deleted = yield* admissionQuery("AdmissionWriter.deleteInvite", () =>
    tx.delete(invite).where(eq(invite.id, usable.id)).returning({ id: invite.id }),
  );
  if (Array.isArrayEmpty(deleted)) {
    return false;
  }

  if (Array.isReadonlyArrayNonEmpty(usable.roleIds)) {
    yield* admissionQuery("AdmissionWriter.grantRoles", () =>
      tx.insert(memberRole).values(Array.map(usable.roleIds, (roleId) => ({ userId, roleId }))),
    );
  }

  return true;
});
