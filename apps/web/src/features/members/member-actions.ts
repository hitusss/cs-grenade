import type { MutationWorkflow } from "@/features/sync/mutation";

import { mutators } from "@cs-grenade/sync";

interface RoleChange {
  readonly userId: string;
  readonly roleId: string;
}

export const giveRole =
  ({ userId, roleId }: RoleChange): MutationWorkflow =>
  (submit) =>
    submit(mutators.members.addRole({ userId, roleId }));

export const takeRole =
  ({ userId, roleId }: RoleChange): MutationWorkflow =>
  (submit) =>
    submit(mutators.members.removeRole({ userId, roleId }));

export const removeMember =
  (userId: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.members.remove({ userId }));

export const transferOwnership =
  (userId: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.ownership.transfer({ userId }));
