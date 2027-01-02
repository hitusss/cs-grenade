import type { Database } from "@cs-grenade/db";
import type { Context } from "effect";

import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth/minimal";
import { Array, Option } from "effect";

import * as authSchema from "@cs-grenade/db/schema/auth";

import { admissionHookErrors, admissionHooks } from "./admission-hooks.ts";
import { admissionPersistenceErrors } from "./admission-query.ts";
import { signupAccountErrors } from "./admission.ts";
import { trackAuthTransactions } from "./auth-transaction.ts";
import { clearCacheOnSessionEnd } from "./clear-cache-on-session-end.ts";

export const admissionErrors = {
  ...admissionHookErrors,
  ...admissionPersistenceErrors,
  ...signupAccountErrors,
} as const;

interface AuthOptions {
  readonly database: Database["Service"];
  readonly baseURL: string;
  readonly onError?: (error: unknown) => void;
  readonly effectContext: Context.Context<never>;
  readonly secret: string;
  readonly ownerSetupToken: string;
  readonly discord: {
    readonly clientId: string;
    readonly clientSecret: string;
  };
}

export const createAuth = (options: AuthOptions) => {
  const { database, currentTransaction } = trackAuthTransactions(options.database);

  return betterAuth({
    baseURL: options.baseURL,
    logger: {
      level: "error",
      log: (_level, _message, ...details: ReadonlyArray<unknown>) =>
        options.onError?.(Option.getOrUndefined(Array.last(details))),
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
};
