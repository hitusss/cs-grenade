import type { InviteFields } from "./invite-form";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";

import { InviteId, InviteSecret, inviteSecretBytes } from "@cs-grenade/contracts/invites";
import { hashInviteSecret, mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";

export const createInvite = ({ lifetime, roleIds }: InviteFields): MutationWorkflow<InviteSecret> =>
  Effect.fn("Invites.create")(function* (submit) {
    const uuid = yield* newUuid;
    const random = yield* SecureRandom.SecureRandom;
    const bytes = yield* random.randomBytes(inviteSecretBytes);
    const id = InviteId.make(uuid);
    const secret = InviteSecret.make(Base64Url.encode(bytes));
    const secretHash = yield* hashInviteSecret(secret);

    yield* submit(mutators.invites.create({ id, secretHash, lifetime, roleIds: [...roleIds] }));

    return secret;
  }, Effect.provide(SecureRandom.layerWebCrypto));

export const revokeInvite =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.invites.revoke({ id }));
