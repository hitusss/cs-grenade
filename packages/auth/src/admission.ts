import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AuthTransaction } from "./auth-transaction.ts";

import { createHash, timingSafeEqual } from "node:crypto";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { APIError, getOAuthState } from "better-auth/api";
import { eq } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { everyoneRoleId, everyoneRoleName, everyoneRoleRank } from "@cs-grenade/contracts/access";
import { AdmissionError, AdmissionState } from "@cs-grenade/contracts/auth";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema";
import { findUsableInvite, schema } from "@cs-grenade/sync";

class AdmissionRefused extends Schema.TaggedError<
  AdmissionRefused,
  { readonly brand: unique symbol }
>()("AdmissionRefused", { code: AdmissionError }) {}

class AdmissionFailed extends Schema.TaggedError<
  AdmissionFailed,
  { readonly brand: unique symbol }
>()("AdmissionFailed", { operation: Schema.String, cause: Schema.Defect() }) {}

const attempt = <A>(operation: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AdmissionFailed({ operation, cause }),
  });

const decodeAdmission = Schema.decodeUnknownOption(AdmissionState);
const currentAdmission = Effect.fn("Admission.current")(function* () {
  const state = yield* attempt("Admission.getOAuthState", () => getOAuthState());
  return Option.getOrUndefined(Option.map(decodeAdmission(state), (value) => value.admission));
});

const messages: Record<AdmissionError, string> = {
  INVITE_REQUIRED: "You need an Invite to join.",
  INVITE_INVALID: "This Invite is no longer valid.",
  SETUP_CLAIMED: "This installation already has an Owner.",
  SETUP_TOKEN_INVALID: "This setup link is not valid.",
};

const runHook = <E>(hook: Effect.Effect<void, E | AdmissionRefused>) =>
  Effect.runPromise(
    hook.pipe(
      Effect.mapError((error) =>
        error instanceof AdmissionRefused
          ? new APIError("FORBIDDEN", { code: error.code, message: messages[error.code] })
          : error,
      ),
    ),
  );

const sha256 = (value: string) => createHash("sha256").update(value).digest();

export const secretsMatch = (given: string, expected: string): boolean =>
  timingSafeEqual(sha256(given), sha256(expected));

export const admissionHooks = <Relations extends AnyRelations>(options: {
  readonly database: NodePgDatabase<Relations>;
  readonly currentTransaction: () => AuthTransaction<Relations> | undefined;
  readonly ownerSetupToken: string;
}) => {
  const { database, currentTransaction, ownerSetupToken } = options;

  const requireInvite = Effect.fn("Admission.requireInvite")(function* (
    db: NodePgDatabase<Relations> | AuthTransaction<Relations>,
    inviteId: string,
  ) {
    const usable = yield* findUsableInvite(
      zeroDrizzle(schema, db),
      inviteId,
      yield* Clock.currentTimeMillis,
    );
    if (!usable) return yield* new AdmissionRefused({ code: "INVITE_INVALID" });
    return usable;
  });

  const requireSetupToken = (token: string) =>
    secretsMatch(token, ownerSetupToken)
      ? Effect.void
      : Effect.fail(new AdmissionRefused({ code: "SETUP_TOKEN_INVALID" }));

  const check = Effect.fn("Admission.check")(function* () {
    const admission = yield* currentAdmission();
    if (!admission) return yield* new AdmissionRefused({ code: "INVITE_REQUIRED" });
    const db = currentTransaction() ?? database;
    if (admission.kind === "setup") {
      yield* requireSetupToken(admission.token);
      const claimed = yield* attempt("Admission.lookupOwner", () =>
        db.select({ id: instance.id }).from(instance).limit(1),
      );
      if (claimed.length > 0) return yield* new AdmissionRefused({ code: "SETUP_CLAIMED" });
      return;
    }
    yield* requireInvite(db, admission.inviteId);
  });

  const claimOwnership = Effect.fn("Admission.claimOwnership")(function* (
    tx: AuthTransaction<Relations>,
    userId: string,
  ) {
    const claimed = yield* attempt("Admission.insertOwner", () =>
      tx
        .insert(instance)
        .values({ id: "instance", ownerId: userId })
        .onConflictDoNothing()
        .returning({ id: instance.id }),
    );
    if (claimed.length === 0) return yield* new AdmissionRefused({ code: "SETUP_CLAIMED" });
    yield* attempt("Admission.createEveryone", () =>
      tx
        .insert(role)
        .values({ id: everyoneRoleId, name: everyoneRoleName, rank: everyoneRoleRank })
        .onConflictDoNothing(),
    );
  });

  const consumeInvite = Effect.fn("Admission.consumeInvite")(function* (
    tx: AuthTransaction<Relations>,
    userId: string,
    inviteId: string,
  ) {
    const usable = yield* requireInvite(tx, inviteId);
    const deleted = yield* attempt("Admission.deleteInvite", () =>
      tx.delete(invite).where(eq(invite.id, usable.id)).returning({ id: invite.id }),
    );
    if (deleted.length === 0) return yield* new AdmissionRefused({ code: "INVITE_INVALID" });
    if (usable.roleIds.length > 0) {
      yield* attempt("Admission.grantRoles", () =>
        tx.insert(memberRole).values(usable.roleIds.map((roleId) => ({ userId, roleId }))),
      );
    }
  });

  const claim = Effect.fn("Admission.claim")(function* (userId: string) {
    const admission = yield* currentAdmission();
    if (admission === undefined) return;
    const tx = currentTransaction();
    if (tx === undefined)
      return yield* Effect.die(new Error("Admissions are claimed in the signup transaction"));
    if (admission.kind === "setup") {
      yield* requireSetupToken(admission.token);
      return yield* claimOwnership(tx, userId);
    }
    yield* consumeInvite(tx, userId, admission.inviteId);
  });

  return {
    user: { create: { before: () => runHook(check()) } },
    account: {
      create: { before: (account: { readonly userId: string }) => runHook(claim(account.userId)) },
    },
  };
};
