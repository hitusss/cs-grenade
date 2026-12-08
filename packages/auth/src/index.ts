import type { AnyRelations } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";

import * as authSchema from "@cs-grenade/db/schema/auth";

export interface AuthOptions<Relations extends AnyRelations> {
  readonly database: NodePgDatabase<Relations>;
  readonly baseURL: string;
  readonly secret: string;
  readonly discord: {
    readonly clientId: string;
    readonly clientSecret: string;
  };
}

export function createAuth<Relations extends AnyRelations>(options: AuthOptions<Relations>) {
  return betterAuth({
    baseURL: options.baseURL,
    secret: options.secret,
    database: drizzleAdapter(options.database, {
      provider: "pg",
      schema: authSchema,
    }),
    socialProviders: {
      discord: {
        ...options.discord,
        disableSignUp: true,
      },
    },
    account: { accountLinking: { enabled: false } },
  });
}
