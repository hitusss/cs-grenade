import type { Database } from "@cs-grenade/db";
import type { AuthTransaction } from "./auth-transaction.ts";

import { eq } from "drizzle-orm";
import { Array, Effect, Layer } from "effect";

import {
  everyoneRoleId,
  everyoneRoleName,
  everyoneRoleRank,
  instanceId,
} from "@cs-grenade/contracts/access";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema/access";

import { admissionQuery } from "./admission-query.ts";
import {
  AdmissionPersistenceError,
  AdmissionReader,
  AdmissionWriter,
} from "./admission-repository.ts";
import { findInviteBySecret } from "./find-invite-by-secret.ts";
import { authOperation } from "./telemetry-names.ts";

export const layerAdmissionReader = (db: Database["Service"] | AuthTransaction) =>
  Layer.succeed(
    AdmissionReader,
    AdmissionReader.of({
      hasOwner: Effect.gen(function* () {
        const rows = yield* admissionQuery("AdmissionReader.lookupOwner", () =>
          db.select({ id: instance.id }).from(instance).limit(1),
        );

        return Array.isArrayNonEmpty(rows);
      }).pipe(Effect.withSpan(authOperation("AdmissionReader.hasOwner"))),
      findInvite: Effect.fn(authOperation("AdmissionReader.findInvite"))(function* (secret, now) {
        yield* admissionQuery("AdmissionReader.lockRanks", () =>
          db.select({ id: instance.id }).from(instance).for("share"),
        );

        return yield* Effect.mapError(
          findInviteBySecret(db, { secret, now }),
          (cause) =>
            new AdmissionPersistenceError({ operation: "AdmissionReader.findInvite", cause }),
        );
      }),
    }),
  );

export const layerAdmissionWriter = (tx: AuthTransaction) =>
  Layer.succeed(
    AdmissionWriter,
    AdmissionWriter.of({
      claimOwnership: Effect.fn(authOperation("AdmissionWriter.claimOwnership"))(
        function* (userId) {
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
        },
      ),
      consumeInvite: Effect.fn(authOperation("AdmissionWriter.consumeInvite"))(
        function* (userId, usable) {
          const deleted = yield* admissionQuery("AdmissionWriter.deleteInvite", () =>
            tx.delete(invite).where(eq(invite.id, usable.id)).returning({ id: invite.id }),
          );
          if (Array.isArrayEmpty(deleted)) {
            return false;
          }

          if (Array.isReadonlyArrayNonEmpty(usable.roleIds)) {
            yield* admissionQuery("AdmissionWriter.grantRoles", () =>
              tx
                .insert(memberRole)
                .values(Array.map(usable.roleIds, (roleId) => ({ userId, roleId }))),
            );
          }

          return true;
        },
      ),
    }),
  );
