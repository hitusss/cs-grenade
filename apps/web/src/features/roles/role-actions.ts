import type { RoleChanges } from "./role-edits";
import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { RoleId, type RoleIdsHighestFirst } from "@cs-grenade/contracts/access";
import { mutators } from "@cs-grenade/sync";

export const createRole = (select: (id: RoleId) => void): MutationWorkflow =>
  Effect.fn("Roles.create")(function* (submit: SubmitMutation) {
    const random = yield* SecureRandom.SecureRandom;
    const uuid = yield* random.uuidV4();

    const id = RoleId.make(uuid);
    const mutation = submit(mutators.roles.create({ id, name: "new role" }));
    select(id);
    yield* mutation;
  }, Effect.provide(SecureRandom.layerWebCrypto));

export const reorderRoles =
  (order: RoleIdsHighestFirst): MutationWorkflow =>
  (submit) =>
    submit(mutators.roles.reorder({ order: [...order] }));

export const updateRole =
  (
    id: string,
    { changes, onSaved }: { readonly changes: RoleChanges; readonly onSaved: () => void },
  ): MutationWorkflow =>
  (submit) =>
    submit(mutators.roles.update({ id, ...changes })).pipe(Effect.tap(() => Effect.sync(onSaved)));

export const deleteRole =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.roles.delete({ id }));
