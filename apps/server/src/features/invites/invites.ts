import { Clock, Context, Data, Effect, Layer, Option, Schema } from "effect";

import { findInviteBySecret } from "@cs-grenade/auth";
import { InvitePreview, type InviteSecret } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";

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

const decodePreview = Schema.decodeEffect(InvitePreview);

export class InviteRepository extends Context.Service<
  InviteRepository,
  {
    readonly findUsable: (
      secret: InviteSecret,
      now: number,
    ) => Effect.Effect<Option.Option<InvitePreview>, InviteLookupError | InvalidInvitePreview>;
  }
>()("@cs-grenade/server/features/invites/InviteRepository") {
  static readonly layer = Layer.effect(
    InviteRepository,
    Effect.gen(function* () {
      const database = yield* Database;
      const findUsable = Effect.fn(operations.invite)(function* (
        secret: InviteSecret,
        now: number,
      ) {
        const invite = yield* Effect.mapError(
          findInviteBySecret(database, { secret, now }),
          (cause) => new InviteLookupError({ cause }),
        );
        if (Option.isNone(invite)) {
          return Option.none<InvitePreview>();
        }

        const preview = yield* Effect.mapError(
          decodePreview({ expiresAt: Option.getOrNull(invite.value.expiresAt) }),
          (cause) => new InvalidInvitePreview({ cause }),
        );

        return Option.some(preview);
      }, observeOperation.invite);

      return InviteRepository.of({ findUsable });
    }),
  );
}

class InviteNotUsable extends Data.TaggedError("InviteNotUsable") {}

export const previewInvite = Effect.fn(operations.preview)(function* (secret: InviteSecret) {
  const repository = yield* InviteRepository;
  const now = yield* Clock.currentTimeMillis;
  const preview = yield* repository.findUsable(secret, now);
  if (Option.isNone(preview)) {
    return yield* new InviteNotUsable();
  }

  return preview.value;
});
