import type { Mutator, ReadonlyJSONValue, Transaction } from "@rocicorp/zero";
import type { SyncContext } from "./context.ts";
import type { SyncSchema } from "./schema.ts";

import { mustGetMutator } from "@rocicorp/zero";

import { loadAccess } from "./access/load.ts";
import { mutators } from "./mutators.ts";

export const runMutationWithFreshAccess = async (
  tx: Transaction<SyncSchema>,
  userID: string,
  name: string,
  args: ReadonlyJSONValue | undefined,
): Promise<void> => {
  const mutator: Mutator<ReadonlyJSONValue | undefined, SyncSchema, SyncContext> = mustGetMutator(
    mutators,
    name,
  );
  const access = await loadAccess(tx, userID);
  await mutator.fn({ args, tx, ctx: { location: "server", userID, access } });
};
