import type { InviteLifetime } from "@cs-grenade/contracts";
import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect } from "effect";

import { mutators } from "@cs-grenade/sync";

import { newInviteId } from "./invite-link";

export const createInvite = Effect.fn("Invites.create")(function* (
  submit: SubmitMutation,
  lifetime: InviteLifetime,
  roleIds: ReadonlyArray<string>,
) {
  const id = newInviteId();
  yield* submit(mutators.invites.create({ id, lifetime, roleIds: [...roleIds] }));
  return id;
});

export const revokeInvite =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.invites.revoke({ id }));
