import type { MutationWorkflow, SubmitMutation } from "@/features/sync/mutation";

import { Effect, Schema } from "effect";

import { RoleId, type Permission, type RoleIdsHighestFirst } from "@cs-grenade/contracts/access";
import { mutators, RoleName, type Role, type RolePermission } from "@cs-grenade/sync";

interface Draft {
  readonly name: string;
  readonly color: string | null;
  readonly permissions: ReadonlyArray<Permission>;
}
export type RoleChanges = Partial<Draft>;

export function editRole(
  role: Role & { readonly rolePermissions: ReadonlyArray<RolePermission> },
  edits: RoleChanges,
) {
  const saved = role.rolePermissions.map(({ permission }) => permission);
  const draft: Draft = { name: role.name, color: role.color, permissions: saved, ...edits };
  const name = draft.name.trim();
  const samePermissions =
    draft.permissions.length === saved.length &&
    draft.permissions.every((permission) => saved.includes(permission));
  const changes: RoleChanges = {
    ...(name !== role.name ? { name } : {}),
    ...(draft.color !== role.color ? { color: draft.color } : {}),
    ...(samePermissions ? {} : { permissions: draft.permissions }),
  };
  return {
    draft,
    changes,
    dirty: Object.keys(changes).length > 0,
    valid: Schema.is(RoleName)(name),
  };
}

export const createRole = (select: (id: RoleId) => void): MutationWorkflow =>
  Effect.fn("Roles.create")(function* (submit: SubmitMutation) {
    const id = RoleId.make(crypto.randomUUID());
    const mutation = submit(mutators.roles.create({ id, name: "new role" }));
    select(id);
    yield* mutation;
  });

export const reorderRoles =
  (order: RoleIdsHighestFirst): MutationWorkflow =>
  (submit) =>
    submit(mutators.roles.reorder({ order: [...order] }));

export const updateRole =
  (id: string, changes: RoleChanges): MutationWorkflow =>
  (submit) =>
    submit(mutators.roles.update({ id, ...changes }));

export const deleteRole =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.roles.delete({ id }));
