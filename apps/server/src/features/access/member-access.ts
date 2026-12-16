import type { UserId } from "@cs-grenade/contracts/auth";

import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Context, Effect, Layer, Schema } from "effect";

import { Database } from "@cs-grenade/db";
import { loadAccess, schema, type Access } from "@cs-grenade/sync";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class MemberAccessError extends Schema.TaggedError<
  MemberAccessError,
  { readonly brand: unique symbol }
>()("MemberAccessError", { cause: Schema.Defect() }) {}

export class MemberAccess extends Context.Service<
  MemberAccess,
  { readonly load: (userID: UserId) => Effect.Effect<Access, MemberAccessError> }
>()("@cs-grenade/server/features/access/MemberAccess") {
  static readonly layer = Layer.effect(
    MemberAccess,
    Effect.gen(function* () {
      const db = zeroDrizzle(schema, yield* Database);
      const load = Effect.fn(operations.access)(function* (userID: UserId) {
        return yield* loadAccess(db, userID).pipe(
          Effect.mapError((cause) => new MemberAccessError({ cause })),
        );
      }, observeOperation(operations.access));
      return MemberAccess.of({ load });
    }),
  );
}
