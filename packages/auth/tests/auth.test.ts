import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { Context } from "effect";
import { describe, expect, test } from "vite-plus/test";

import { createAuth, secretsMatch } from "../src/index.ts";

const baseURL = "https://team.example.test";
const auth = createAuth({
  database: drizzle({ client: new PGlite() }) as unknown as NodePgDatabase,
  baseURL,
  secret: "test-only-secret-851e15991b61d110fbcbdebfc3d2d269",
  ownerSetupToken: "test-only-setup-token",
  discord: {
    clientId: "discord-test-client",
    clientSecret: "discord-test-secret",
  },
  effectContext: Context.empty(),
});

describe("auth factory", () => {
  test("email signup is not available", async () => {
    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: baseURL },
        body: JSON.stringify({
          name: "Test",
          email: "test@example.test",
          password: "test-password",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
    });
  });

  test("configures only Discord, where signing in never creates an account by itself", async () => {
    const context = await auth.$context;

    expect(context.socialProviders.map((provider) => provider.id)).toEqual(["discord"]);
    expect(context.socialProviders[0]?.disableImplicitSignUp).toBe(true);
  });
});

describe("secretsMatch", () => {
  test("matches only the same secret", async () => {
    expect(secretsMatch("setup-token", "setup-token")).toBe(true);
    expect(secretsMatch("setup-token", "setup-tokem")).toBe(false);
    expect(secretsMatch("", "setup-token")).toBe(false);
  });
});
