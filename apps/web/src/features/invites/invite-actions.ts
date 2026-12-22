import type { InviteLifetime } from "@cs-grenade/contracts/invites";
import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";

import { InviteId, inviteIdBytes } from "@cs-grenade/contracts/invites";
import { mutators } from "@cs-grenade/sync";

export const createInvite = Effect.fn("Invites.create")(function* (
  submit: SubmitMutation,
  {
    lifetime,
    roleIds,
  }: { readonly lifetime: InviteLifetime; readonly roleIds: ReadonlyArray<string> },
) {
  const random = yield* SecureRandom.SecureRandom;
  const bytes = yield* random.randomBytes(inviteIdBytes);
  const id = InviteId.make(Base64Url.encode(bytes));

  yield* submit(mutators.invites.create({ id, lifetime, roleIds: [...roleIds] }));

  return id;
}, Effect.provide(SecureRandom.layerWebCrypto));

export const revokeInvite =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.invites.revoke({ id }));
