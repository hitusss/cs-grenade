import { Clock, Context, Effect, Layer, Option, Schema } from "effect";

import { findInviteBySecret } from "@cs-grenade/auth";
import { InviteNotFound, InvitePreview, type InviteSecret } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

class InviteLookupError extends Schema.TaggedError<
  InviteLookupError,
  { readonly brand: unique symbol }
>()("InviteLookupError", { cause: Schema.Defect() }) {}

export const inviteErrors = {
  [InviteLookupError.identifier]: "database",
} as const;

const lookupError = (cause: unknown) => new InviteLookupError({ cause });

const decodePreview = Schema.decodeEffect(InvitePreview);

export class InviteRepository extends Context.Service<
  InviteRepository,
  {
    readonly findUsable: (
      secret: InviteSecret,
      now: number,
    ) => Effect.Effect<Option.Option<InvitePreview>, InviteLookupError>;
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
          lookupError,
        );
        if (Option.isNone(invite)) {
          return Option.none<InvitePreview>();
        }

        const preview = yield* Effect.mapError(
          decodePreview({ expiresAt: Option.getOrNull(invite.value.expiresAt) }),
          lookupError,
        );

        return Option.some(preview);
      }, observeOperation.invite);

      return InviteRepository.of({ findUsable });
    }),
  );
}

export const previewInvite = Effect.fn(operations.preview)(function* (secret: InviteSecret) {
  const repository = yield* InviteRepository;
  const now = yield* Clock.currentTimeMillis;
  const preview = yield* repository.findUsable(secret, now);
  if (Option.isNone(preview)) {
    return yield* new InviteNotFound();
  }

  return preview.value;
});
