import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase, NodePgTransaction } from "drizzle-orm/node-postgres";

import { AsyncLocalStorage } from "node:async_hooks";
import { Option } from "effect";

export type AuthTransaction<Relations extends AnyRelations> = NodePgTransaction<Relations>;

/**
 * Better Auth creates a user and their account in one transaction, but its
 * database hooks only see its own adapter.
 */
export const trackAuthTransactions = <Relations extends AnyRelations>(
  database: NodePgDatabase<Relations>,
) => {
  const current = new AsyncLocalStorage<AuthTransaction<Relations>>();
  const tracked = new Proxy(database, {
    get(target, property, receiver) {
      if (property !== "transaction") {
        return Reflect.get(target, property, receiver);
      } else {
        return ((run, config) =>
          target.transaction(
            (tx) => current.run(tx, () => run(tx)),
            config,
          )) satisfies NodePgDatabase<Relations>["transaction"];
      }
    },
  });

  return { database: tracked, currentTransaction: () => Option.fromNullishOr(current.getStore()) };
};
