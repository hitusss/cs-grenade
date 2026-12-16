import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { Clock, Context, Effect, Layer, Option, Schema } from "effect";

import { InviteId, InviteNotFound, InvitePreview } from "@cs-grenade/contracts/invites";
import { Database } from "@cs-grenade/db";
import { findUsableInvite, schema } from "@cs-grenade/sync";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class InviteLookupError extends Schema.TaggedError<
  InviteLookupError,
  { readonly brand: unique symbol }
>()("InviteLookupError", { cause: Schema.Defect() }) {}

const decodePreview = Schema.decodeUnknownEffect(InvitePreview);

export class InviteRepository extends Context.Service<
  InviteRepository,
  {
    readonly findUsable: (
      id: InviteId,
      now: number,
    ) => Effect.Effect<Option.Option<InvitePreview>, InviteLookupError>;
  }
>()("@cs-grenade/server/features/invites/InviteRepository") {
  static readonly layer = Layer.effect(
    InviteRepository,
    Effect.gen(function* () {
      const db = zeroDrizzle(schema, yield* Database);
      const findUsable = Effect.fn(operations.invite)(
        function* (id: InviteId, now: number) {
          const found = yield* findUsableInvite(db, id, now);
          if (Option.isNone(found)) return Option.none<InvitePreview>();
          return Option.some(yield* decodePreview(found.value));
        },
        Effect.mapError((cause) => new InviteLookupError({ cause })),
        observeOperation(operations.invite),
      );
      return InviteRepository.of({ findUsable });
    }),
  );
}

export const previewInvite = Effect.fn(operations.preview)(function* (id: InviteId) {
  const repository = yield* InviteRepository;
  const preview = yield* repository.findUsable(id, yield* Clock.currentTimeMillis);
  if (Option.isNone(preview)) return yield* new InviteNotFound();
  return preview.value;
});
