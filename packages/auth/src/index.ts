import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Context } from "effect";

import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";

import * as authSchema from "@cs-grenade/db/schema/auth";

import { admissionHooks } from "./admission-hooks.ts";
import { trackAuthTransactions } from "./auth-transaction.ts";
import { clearCacheOnSessionEnd } from "./clear-cache-on-session-end.ts";

export { findInviteBySecret } from "./find-invite-by-secret.ts";
export { secretsMatch } from "./secrets.ts";
export { authOperations } from "./telemetry-names.ts";

export interface AuthOptions<Relations extends AnyRelations> {
  readonly database: NodePgDatabase<Relations>;
  readonly baseURL: string;
  readonly onError?: () => void;
  readonly effectContext: Context.Context<never>;
  readonly secret: string;
  readonly ownerSetupToken: string;
  readonly discord: {
    readonly clientId: string;
    readonly clientSecret: string;
  };
}

export function createAuth<Relations extends AnyRelations>(options: AuthOptions<Relations>) {
  const { database, currentTransaction } = trackAuthTransactions(options.database);
  return betterAuth({
    baseURL: options.baseURL,
    logger: {
      level: "error",
      log: () => options.onError?.(),
    },
    secret: options.secret,
    database: drizzleAdapter(database, {
      provider: "pg",
      schema: authSchema,
      transaction: true,
    }),
    socialProviders: {
      discord: {
        ...options.discord,
        disableImplicitSignUp: true,
      },
    },
    disabledPaths: ["/update-user"],
    rateLimit: { enabled: false },
    account: { accountLinking: { enabled: false } },
    hooks: { after: clearCacheOnSessionEnd },
    databaseHooks: admissionHooks({
      database: options.database,
      currentTransaction,
      ownerSetupToken: options.ownerSetupToken,
      effectContext: options.effectContext,
    }),
  });
}
