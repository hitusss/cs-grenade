import type { Database } from "@cs-grenade/db";
import type { relations } from "@cs-grenade/db/relations";
import type { NodePgTransaction } from "drizzle-orm/node-postgres";

import { AsyncLocalStorage } from "node:async_hooks";
import { Option } from "effect";

export type AuthTransaction = NodePgTransaction<typeof relations>;

// Better Auth creates a user and their account in one transaction, but gives its database hooks only its own
// adapter, not the Drizzle transaction: @better-auth/core/dist/context/transaction.mjs
export const trackAuthTransactions = (database: Database["Service"]) => {
  const current = new AsyncLocalStorage<AuthTransaction>();
  const tracked = new Proxy(database, {
    get(target, property, receiver) {
      if (property !== "transaction") {
        return Reflect.get(target, property, receiver);
      }

      return ((run, config) =>
        target.transaction(
          (tx) => current.run(tx, () => run(tx)),
          config,
        )) satisfies Database["Service"]["transaction"];
    },
  });

  return { database: tracked, currentTransaction: () => Option.fromNullishOr(current.getStore()) };
};
