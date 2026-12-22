import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Clock, Context, Data, Effect, Layer, Option, Schema } from "effect";

import { InviteId, InvitePreview } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";
import { findUsableInvite, schema } from "@cs-grenade/sync";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

export class InviteLookupError extends Schema.TaggedError<
  InviteLookupError,
  { readonly brand: unique symbol }
>()("InviteLookupError", { cause: Schema.Defect() }) {}

export class InvalidInvitePreview extends Schema.TaggedError<
  InvalidInvitePreview,
  { readonly brand: unique symbol }
>()("InvalidInvitePreview", { cause: Schema.Defect() }) {}

export const inviteErrors = {
  [InviteLookupError.identifier]: "database",
  [InvalidInvitePreview.identifier]: "database",
} as const;

const decodePreview = Schema.decodeUnknownEffect(InvitePreview);

export class InviteRepository extends Context.Service<
  InviteRepository,
  {
    readonly findUsable: (
      id: InviteId,
      now: number,
    ) => Effect.Effect<Option.Option<InvitePreview>, InviteLookupError | InvalidInvitePreview>;
  }
>()("@cs-grenade/server/features/invites/InviteRepository") {
  static readonly layer = Layer.effect(
    InviteRepository,
    Effect.gen(function* () {
      const database = yield* Database;
      const db = zeroDrizzle(schema, database);
      const findUsable = Effect.fn(operations.invite)(function* (id: InviteId, now: number) {
        const invite = yield* Effect.catchTag(
          findUsableInvite(db, { inviteId: id, now }),
          "SyncOperationError",
          (cause) => Effect.fail(new InviteLookupError({ cause })),
        );
        if (Option.isNone(invite)) {
          return Option.none<InvitePreview>();
        }

        const preview = yield* Effect.mapError(
          decodePreview(invite.value),
          (cause) => new InvalidInvitePreview({ cause }),
        );

        return Option.some(preview);
      }, observeOperation.invite);

      return InviteRepository.of({ findUsable });
    }),
  );
}

class InviteNotUsable extends Data.TaggedError("InviteNotUsable")<{
  readonly inviteId: InviteId;
}> {}

export const previewInvite = Effect.fn(operations.preview)(function* (id: InviteId) {
  const repository = yield* InviteRepository;
  const now = yield* Clock.currentTimeMillis;
  const preview = yield* repository.findUsable(id, now);
  if (Option.isNone(preview)) {
    return yield* new InviteNotUsable({ inviteId: id });
  }

  return preview.value;
});
