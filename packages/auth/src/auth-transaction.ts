import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { AsyncLocalStorage } from "node:async_hooks";

export type AuthTransaction<Relations extends AnyRelations> = Parameters<
  Parameters<NodePgDatabase<Relations>["transaction"]>[0]
>[0];

/**
 * Better Auth creates a user and their account in one transaction, but its
 * database hooks only see its own adapter. Handing it a database whose
 * transactions are recorded lets the hooks write in that same transaction,
 * so a failed account insert also undoes what the hooks claimed.
 */
export const trackAuthTransactions = <Relations extends AnyRelations>(
  database: NodePgDatabase<Relations>,
) => {
  const current = new AsyncLocalStorage<AuthTransaction<Relations>>();
  const tracked = new Proxy(database, {
    get(target, property, receiver) {
      if (property !== "transaction") return Reflect.get(target, property, receiver);
      return ((run, config) =>
        target.transaction(
          (tx) => current.run(tx, () => run(tx)),
          config,
        )) satisfies NodePgDatabase<Relations>["transaction"];
    },
  });
  return { database: tracked, currentTransaction: () => current.getStore() };
};
