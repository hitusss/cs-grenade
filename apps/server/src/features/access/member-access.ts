import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { Database } from "@cs-grenade/db";
import { loadAccess, schema, type Access } from "@cs-grenade/sync";

import { observeOperation } from "../../operation-telemetry.ts";
import { operations } from "../../telemetry-names.ts";

export class MemberAccessError extends Schema.TaggedError<
  MemberAccessError,
  { readonly brand: unique symbol }
>()("MemberAccessError", { cause: Schema.Defect() }) {}

export class MemberAccess extends Context.Service<
  MemberAccess,
  { readonly load: (userID: string) => Effect.Effect<Access, MemberAccessError> }
>()("@cs-grenade/server/features/access/MemberAccess") {
  static readonly layer = Layer.effect(
    MemberAccess,
    Effect.gen(function* () {
      const db = zeroDrizzle(schema, yield* Database);
      const load = Effect.fn(operations.access)(function* (userID: string) {
        return yield* Effect.tryPromise({
          try: () => loadAccess(db, userID),
          catch: (cause) => new MemberAccessError({ cause }),
        });
      }, observeOperation(operations.access));
      return MemberAccess.of({ load });
    }),
  );
}
