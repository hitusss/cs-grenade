import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { drizzle } from "drizzle-orm/pglite";
import { Array, Context } from "effect";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { migratedPGlite } from "@cs-grenade/db/testing";

import { createAuth, secretsMatch } from "../src/index.ts";

const baseURL = "https://team.example.test";

const client = migratedPGlite();

beforeAll(() => client.waitReady);

afterAll(() => client.close());

const auth = createAuth({
  database: drizzle({ client }) as unknown as NodePgDatabase,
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

  test("changing a name or avatar is not available", async () => {
    const response = await auth.handler(
      new globalThis.Request(`${baseURL}/api/auth/update-user`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: baseURL },
        body: JSON.stringify({ name: "Impostor", image: "https://tracker.example.test/a.png" }),
      }),
    );

    expect(response.status).toBe(404);
  });

  test("configures only Discord, where signing in never creates an account by itself", async () => {
    const context = await auth.$context;

    expect(Array.map(context.socialProviders, (provider) => provider.id)).toEqual(["discord"]);
    expect(context.socialProviders[0]?.disableImplicitSignUp).toBe(true);
  });
});

describe("secretsMatch", () => {
  test("matches only the same secret", async () => {
    const expected = "setup-token";
    expect(secretsMatch({ given: expected, expected })).toBe(true);
    expect(secretsMatch({ given: "setup-tokem", expected })).toBe(false);
    expect(secretsMatch({ given: "", expected })).toBe(false);
  });
});
