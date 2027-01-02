import type { Mutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

import { InviteSecret } from "@cs-grenade/contracts/invites";

import { MutationError } from "@/features/sync/mutation";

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

export const creationOutcomeOf = (creation: Mutation<InviteSecret>) =>
  creation.pipe(
    Effect.map((secret) => InviteCreation.cases.Created.make({ secret })),
    Effect.catch(creationFailed),
  );
