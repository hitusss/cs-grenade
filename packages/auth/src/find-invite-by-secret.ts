import type { InviteSecret } from "@cs-grenade/contracts/invites";
import type { Database } from "@cs-grenade/db";
import type { UsableInvite } from "@cs-grenade/sync";
import type { AuthTransaction } from "./auth-transaction.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { eq } from "drizzle-orm";
import { Array, Effect, Option } from "effect";

import { InviteId } from "@cs-grenade/contracts/invites";
import { invite } from "@cs-grenade/db/schema/access";
import { findUsableInvite, hashInviteSecret, schema } from "@cs-grenade/sync";

import { admissionQuery } from "./admission-query.ts";
import { AdmissionPersistenceError } from "./admission-repository.ts";
import { authOperation } from "./telemetry-names.ts";

export const findInviteBySecret = Effect.fn(authOperation("Admission.findInviteBySecret"))(
  function* (
    db: Database["Service"] | AuthTransaction,
    { secret, now }: { readonly secret: InviteSecret; readonly now: number },
  ) {
    const secretHash = yield* hashInviteSecret(secret);
    const rows = yield* admissionQuery("Admission.lookupInviteSecret", () =>
      db.select({ id: invite.id }).from(invite).where(eq(invite.secretHash, secretHash)),
    );
    const stored = Array.head(rows);
    if (Option.isNone(stored)) {
      return Option.none<UsableInvite>();
    }

    return yield* findUsableInvite(zeroDrizzle(schema, db), {
      inviteId: InviteId.make(stored.value.id),
      now,
    });
  },
  Effect.catchTag("SyncOperationError", ({ operation, cause }) =>
    Effect.fail(new AdmissionPersistenceError({ operation, cause })),
  ),
);
