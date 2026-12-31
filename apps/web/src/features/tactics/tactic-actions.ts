import type { MutationWorkflow } from "@/features/sync/mutation";

import { mutators } from "@cs-grenade/sync";

export const deleteTactic =
  (id: string): MutationWorkflow =>
  (submit) =>
    submit(mutators.tactics.delete({ id }));
