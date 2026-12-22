import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AuthTransaction } from "./auth-transaction.ts";
import type { AuthOperation } from "./telemetry-names.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { eq } from "drizzle-orm";
import { Array, Effect, Layer } from "effect";

import { everyoneRoleId, everyoneRoleName, everyoneRoleRank } from "@cs-grenade/contracts/access";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema";
import { database, observeDependency } from "@cs-grenade/observability/dependency";
import { findUsableInvite, schema } from "@cs-grenade/sync";

import {
  AdmissionPersistenceError,
  AdmissionReader,
  AdmissionWriter,
} from "./admission-repository.ts";
import { authOperation } from "./telemetry-names.ts";

const query = <A>(operation: AuthOperation, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AdmissionPersistenceError({ operation, cause }),
  }).pipe(observeDependency(database, { operation }), Effect.withSpan(operation));

export const layerAdmissionReader = <Relations extends AnyRelations>(
  db: NodePgDatabase<Relations> | AuthTransaction<Relations>,
) =>
  Layer.succeed(
    AdmissionReader,
    AdmissionReader.of({
      hasOwner: Effect.gen(function* () {
        const rows = yield* query("AdmissionReader.lookupOwner", () =>
          db.select({ id: instance.id }).from(instance).limit(1),
        );

        return Array.isArrayNonEmpty(rows);
      }).pipe(Effect.withSpan(authOperation("AdmissionReader.hasOwner"))),
      findInvite: Effect.fn(authOperation("AdmissionReader.findInvite"))(function* (id, now) {
        return yield* Effect.mapError(
          findUsableInvite(zeroDrizzle(schema, db), { inviteId: id, now }),
          (cause) =>
            new AdmissionPersistenceError({ operation: "AdmissionReader.findInvite", cause }),
        );
      }),
    }),
  );

export const layerAdmissionWriter = <Relations extends AnyRelations>(
  tx: AuthTransaction<Relations>,
) =>
  Layer.succeed(
    AdmissionWriter,
    AdmissionWriter.of({
      claimOwnership: Effect.fn(authOperation("AdmissionWriter.claimOwnership"))(
        function* (userId) {
          const claimed = yield* query("AdmissionWriter.insertOwner", () =>
            tx
              .insert(instance)
              .values({ id: "instance", ownerId: userId })
              .onConflictDoNothing()
              .returning({ id: instance.id }),
          );
          if (Array.isArrayEmpty(claimed)) {
            return false;
          }

          yield* query("AdmissionWriter.createEveryone", () =>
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
          const deleted = yield* query("AdmissionWriter.deleteInvite", () =>
            tx.delete(invite).where(eq(invite.id, usable.id)).returning({ id: invite.id }),
          );
          if (Array.isArrayEmpty(deleted)) {
            return false;
          }

          if (Array.isReadonlyArrayNonEmpty(usable.roleIds)) {
            yield* query("AdmissionWriter.grantRoles", () =>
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
