import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AuthTransaction } from "./auth-transaction.ts";

import { createHash, timingSafeEqual } from "node:crypto";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { APIError, getOAuthState } from "better-auth/api";
import { eq } from "drizzle-orm";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { everyoneRoleId, everyoneRoleName, everyoneRoleRank } from "@cs-grenade/contracts/access";
import { type Admission, type AdmissionError, AdmissionState } from "@cs-grenade/contracts/auth";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema";
import { findUsableInvite, schema } from "@cs-grenade/sync";

const decodeAdmission = Schema.decodeUnknownOption(AdmissionState);

const currentAdmission = async (): Promise<Admission | undefined> =>
  Option.getOrUndefined(
    Option.map(decodeAdmission(await getOAuthState()), (state) => state.admission),
  );

const messages: Record<AdmissionError, string> = {
  INVITE_REQUIRED: "You need an Invite to join.",
  INVITE_INVALID: "This Invite is no longer valid.",
  SETUP_CLAIMED: "This installation already has an Owner.",
  SETUP_TOKEN_INVALID: "This setup link is not valid.",
};

const refuse = (code: AdmissionError) =>
  new APIError("FORBIDDEN", { code, message: messages[code] });

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export const secretsMatch = (given: string, expected: string): boolean =>
  timingSafeEqual(sha256(given), sha256(expected));

const claimOwnership = async <Relations extends AnyRelations>(
  tx: AuthTransaction<Relations>,
  userId: string,
): Promise<"claimed" | "SETUP_CLAIMED"> => {
  const claimed = await tx
    .insert(instance)
    .values({ id: "instance", ownerId: userId })
    .onConflictDoNothing()
    .returning({ id: instance.id });
  if (claimed.length === 0) return "SETUP_CLAIMED";
  await tx
    .insert(role)
    .values({ id: everyoneRoleId, name: everyoneRoleName, rank: everyoneRoleRank })
    .onConflictDoNothing();
  return "claimed";
};

const consumeInvite = async <Relations extends AnyRelations>(
  tx: AuthTransaction<Relations>,
  userId: string,
  inviteId: string,
): Promise<"consumed" | "INVITE_INVALID"> => {
  const usable = await findUsableInvite(zeroDrizzle(schema, tx), inviteId, Date.now());
  if (usable === undefined) return "INVITE_INVALID";
  const deleted = await tx
    .delete(invite)
    .where(eq(invite.id, usable.id))
    .returning({ id: invite.id });
  if (deleted.length === 0) return "INVITE_INVALID";
  if (usable.roleIds.length > 0) {
    await tx.insert(memberRole).values(usable.roleIds.map((roleId) => ({ userId, roleId })));
  }
  return "consumed";
};

export const admissionHooks = <Relations extends AnyRelations>(options: {
  readonly database: NodePgDatabase<Relations>;
  readonly currentTransaction: () => AuthTransaction<Relations> | undefined;
  readonly ownerSetupToken: string;
}) => {
  const { database, currentTransaction, ownerSetupToken } = options;

  const check = async (admission: Admission) => {
    const db = currentTransaction() ?? database;
    if (admission.kind === "setup") {
      if (!secretsMatch(admission.token, ownerSetupToken)) throw refuse("SETUP_TOKEN_INVALID");
      const claimed = await db.select({ id: instance.id }).from(instance).limit(1);
      if (claimed.length > 0) throw refuse("SETUP_CLAIMED");
      return;
    }
    const usable = await findUsableInvite(zeroDrizzle(schema, db), admission.inviteId, Date.now());
    if (usable === undefined) throw refuse("INVITE_INVALID");
  };

  const claim = async (tx: AuthTransaction<Relations>, userId: string, admission: Admission) => {
    if (admission.kind === "setup") {
      if (!secretsMatch(admission.token, ownerSetupToken)) throw refuse("SETUP_TOKEN_INVALID");
      const outcome = await claimOwnership(tx, userId);
      if (outcome !== "claimed") throw refuse(outcome);
      return;
    }
    const outcome = await consumeInvite(tx, userId, admission.inviteId);
    if (outcome !== "consumed") throw refuse(outcome);
  };

  return {
    user: {
      create: {
        before: async () => {
          const admission = await currentAdmission();
          if (admission === undefined) throw refuse("INVITE_REQUIRED");
          await check(admission);
        },
      },
    },
    account: {
      create: {
        before: async (account: { readonly userId: string }) => {
          const admission = await currentAdmission();
          // Accounts are only created along with their user, which already needed an Admission.
          if (admission === undefined) return;
          const tx = currentTransaction();
          if (tx === undefined) throw new Error("Admissions are claimed in the signup transaction");
          await claim(tx, account.userId, admission);
        },
      },
    },
  };
};
