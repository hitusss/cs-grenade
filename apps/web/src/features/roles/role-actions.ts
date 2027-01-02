import type { RoleIdsHighestFirst } from "@cs-grenade/contracts/access";
import type { RoleChanges } from "./role-edits";
import type { MutationWorkflow } from "@/features/sync/mutation";

import { Effect } from "effect";

import { RoleId } from "@cs-grenade/contracts/access";
import { mutators } from "@cs-grenade/sync";

import { newUuid } from "@/lib/new-uuid";

export const createRole = (select: (id: RoleId) => void): MutationWorkflow =>
  Effect.fn("Roles.create")(function* (submit) {
    const uuid = yield* newUuid;
    const id = RoleId.make(uuid);
    const mutation = submit(mutators.roles.create({ id, name: "new role" }));
    select(id);
    yield* mutation;
  });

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
