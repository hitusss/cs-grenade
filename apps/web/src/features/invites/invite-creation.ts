import type { InviteFields } from "./invite-form";
import type { SubmitMutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

import { InviteSecret } from "@cs-grenade/contracts/invites";

import { mutationDefect, MutationError } from "@/features/sync/mutation";
import { createInvite } from "./invite-actions";

export const InviteCreation = Schema.TaggedUnion({
  Draft: {},
  Pending: {},
  Failed: { error: MutationError },
  Created: { secret: InviteSecret },
});
export type InviteCreation = typeof InviteCreation.Type;

export const draft = InviteCreation.cases.Draft.make({});

const creationFailed = (error: MutationError) =>
  Effect.succeed(InviteCreation.cases.Failed.make({ error }));

export const submitInvite = (submit: SubmitMutation, fields: InviteFields) =>
  createInvite(submit, fields).pipe(
    Effect.catchDefect(mutationDefect),
    Effect.map((secret) => InviteCreation.cases.Created.make({ secret })),
    Effect.catchTags({
      MutationSubmissionError: creationFailed,
      MutationDefect: creationFailed,
      MutationClientError: creationFailed,
      MutationServerError: creationFailed,
      MutationSyncError: creationFailed,
      MutationTransportError: creationFailed,
    }),
    Effect.satisfiesErrorType<never>(),
  );
