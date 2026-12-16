import type { UserId } from "@cs-grenade/contracts/auth";
import type { InviteId } from "@cs-grenade/contracts/invites";
import type { UsableInvite } from "@cs-grenade/sync";
import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AuthTransaction } from "./auth-transaction.ts";
import type { AuthOperation } from "./telemetry-names.ts";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { eq } from "drizzle-orm";
import { Context, Effect, Layer, type Option, Schema } from "effect";

import { everyoneRoleId, everyoneRoleName, everyoneRoleRank } from "@cs-grenade/contracts/access";
import { instance, invite, memberRole, role } from "@cs-grenade/db/schema";
import { database, observeDependency } from "@cs-grenade/observability/dependency";
import { findUsableInvite, schema } from "@cs-grenade/sync";

import { authOperation } from "./telemetry-names.ts";

export class AdmissionPersistenceError extends Schema.TaggedError<
  AdmissionPersistenceError,
  { readonly brand: unique symbol }
>()("AdmissionPersistenceError", { operation: Schema.String, cause: Schema.Defect() }) {}

const query = <A>(operation: AuthOperation, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new AdmissionPersistenceError({ operation, cause }),
  }).pipe(observeDependency(database, operation), Effect.withSpan(operation));

export class AdmissionReader extends Context.Service<
  AdmissionReader,
  {
    readonly hasOwner: Effect.Effect<boolean, AdmissionPersistenceError>;
    readonly findInvite: (
      id: InviteId,
      now: number,
    ) => Effect.Effect<Option.Option<UsableInvite>, AdmissionPersistenceError>;
  }
>()("@cs-grenade/auth/AdmissionReader") {
  static layer<Relations extends AnyRelations>(
    db: NodePgDatabase<Relations> | AuthTransaction<Relations>,
  ) {
    return Layer.succeed(
      AdmissionReader,
      AdmissionReader.of({
        hasOwner: Effect.gen(function* () {
          const rows = yield* query("AdmissionReader.lookupOwner", () =>
            db.select({ id: instance.id }).from(instance).limit(1),
          );
          return rows.length > 0;
        }).pipe(Effect.withSpan(authOperation("AdmissionReader.hasOwner"))),
        findInvite: Effect.fn(authOperation("AdmissionReader.findInvite"))(function* (id, now) {
          return yield* findUsableInvite(zeroDrizzle(schema, db), id, now).pipe(
            Effect.mapError(
              (cause) =>
                new AdmissionPersistenceError({ operation: "AdmissionReader.findInvite", cause }),
            ),
          );
        }),
      }),
    );
  }
}

export class AdmissionWriter extends Context.Service<
  AdmissionWriter,
  {
    readonly claimOwnership: (userId: UserId) => Effect.Effect<boolean, AdmissionPersistenceError>;
    readonly consumeInvite: (
      userId: UserId,
      usable: UsableInvite,
    ) => Effect.Effect<boolean, AdmissionPersistenceError>;
  }
>()("@cs-grenade/auth/AdmissionWriter") {
  static layer<Relations extends AnyRelations>(tx: AuthTransaction<Relations>) {
    return Layer.succeed(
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
            if (claimed.length === 0) return false;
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
            if (deleted.length === 0) return false;
            if (usable.roleIds.length > 0) {
              yield* query("AdmissionWriter.grantRoles", () =>
                tx.insert(memberRole).values(usable.roleIds.map((roleId) => ({ userId, roleId }))),
              );
            }
            return true;
          },
        ),
      }),
    );
  }
}
