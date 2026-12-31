import type { UserId } from "@cs-grenade/contracts/auth";
import type { InviteSecret } from "@cs-grenade/contracts/invites";
import type { UsableInvite } from "@cs-grenade/sync";

import { Context, type Effect, type Option, Schema } from "effect";

export class AdmissionPersistenceError extends Schema.TaggedError<
  AdmissionPersistenceError,
  { readonly brand: unique symbol }
>()("AdmissionPersistenceError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const admissionPersistenceErrors = {
  [AdmissionPersistenceError.identifier]: "database",
} as const;

export class AdmissionReader extends Context.Service<
  AdmissionReader,
  {
    readonly hasOwner: Effect.Effect<boolean, AdmissionPersistenceError>;
    readonly findInvite: (
      secret: InviteSecret,
      now: number,
    ) => Effect.Effect<Option.Option<UsableInvite>, AdmissionPersistenceError>;
  }
>()("@cs-grenade/auth/AdmissionReader") {}

export class AdmissionWriter extends Context.Service<
  AdmissionWriter,
  {
    readonly claimOwnership: (userId: UserId) => Effect.Effect<boolean, AdmissionPersistenceError>;
    readonly consumeInvite: (
      userId: UserId,
      usable: UsableInvite,
    ) => Effect.Effect<boolean, AdmissionPersistenceError>;
  }
>()("@cs-grenade/auth/AdmissionWriter") {}
