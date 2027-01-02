import type { MutationWorkflow } from "@/features/sync/mutation";

import { mutators } from "@cs-grenade/sync";

export const transferOwnership =
  (userId: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.ownership.transfer({ userId }));
