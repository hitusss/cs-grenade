import type { UserId } from "@cs-grenade/contracts/auth";
import type { InviteSecret } from "@cs-grenade/contracts/invites";
import type { Database } from "@cs-grenade/db";
import type { UsableInvite } from "@cs-grenade/sync";
import type { AuthTransaction } from "./auth-transaction.ts";

import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import { instanceId } from "@cs-grenade/contracts/access";
import { everyoneRoleId, everyoneRoleName, everyoneRoleRank } from "@cs-grenade/contracts/roles";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema/access";

import { admissionQuery } from "./admission-query.ts";
import { findInviteBySecret } from "./find-invite-by-secret.ts";

export type AdmissionDatabase = Database["Service"] | AuthTransaction;

export const hasOwner = Effect.fn("Admission.hasOwner")(function* (db: AdmissionDatabase) {
  const rows = yield* admissionQuery("Admission.lookupOwner", () =>
    db.select({ id: instance.id }).from(instance).limit(1),
  );

  return Array.isArrayNonEmpty(rows);
});

export const findInvite = Effect.fn("Admission.findInvite")(function* (
  db: AdmissionDatabase,
  { secret, now }: { readonly secret: InviteSecret; readonly now: number },
) {
  yield* admissionQuery("Admission.lockRanks", () =>
    db.select({ id: instance.id }).from(instance).for("share"),
  );

  return yield* findInviteBySecret(db, { secret, now });
});

export const claimOwnership = Effect.fn("Admission.claimOwnership")(function* (
  tx: AuthTransaction,
  userId: UserId,
) {
  const claimed = yield* admissionQuery("Admission.insertOwner", () =>
    tx
      .insert(instance)
      .values({ id: instanceId, ownerId: userId })
      .onConflictDoNothing()
      .returning({ id: instance.id }),
  );
  if (Array.isArrayEmpty(claimed)) {
    return false;
  }

  yield* admissionQuery("Admission.createEveryone", () =>
    tx
      .insert(role)
      .values({ id: everyoneRoleId, name: everyoneRoleName, rank: everyoneRoleRank })
      .onConflictDoNothing(),
  );

  return true;
});

export const consumeInvite = Effect.fn("Admission.consumeInvite")(function* (
  tx: AuthTransaction,
  { userId, usable }: { readonly userId: UserId; readonly usable: UsableInvite },
) {
  const deleted = yield* admissionQuery("Admission.deleteInvite", () =>
    tx.delete(invite).where(eq(invite.id, usable.id)).returning({ id: invite.id }),
  );
  if (Array.isArrayEmpty(deleted)) {
    return false;
  }

  if (Array.isReadonlyArrayNonEmpty(usable.roleIds)) {
    yield* admissionQuery("Admission.grantRoles", () =>
      tx.insert(memberRole).values(Array.map(usable.roleIds, (roleId) => ({ userId, roleId }))),
    );
  }

  return true;
});
