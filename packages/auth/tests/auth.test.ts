import type { Database } from "@cs-grenade/db";

import { createHmac } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import { Array, Context } from "effect";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { relations } from "@cs-grenade/db/relations";
import { migratedPGlite } from "@cs-grenade/db/testing";

import { createAuth, secretsMatch } from "../src/index.ts";

const baseURL = "https://team.example.test";

const client = migratedPGlite();

beforeAll(() => client.waitReady);

afterAll(() => client.close());

const secret = "test-only-secret-851e15991b61d110fbcbdebfc3d2d269";

const auth = createAuth({
  database: drizzle({ client, relations }) as unknown as Database["Service"],
  baseURL,
  secret,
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
      new globalThis.Request(`${baseURL}/api/auth/sign-up/email`, {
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

describe("Media in the browser cache", () => {
  const token = "test-session-token";
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  const cookie = `__Secure-better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;

  const clearSiteDataOf = async (path: string, { method }: { readonly method: "GET" | "POST" }) => {
    const response = await auth.handler(
      new globalThis.Request(`${baseURL}/api/auth/${path}`, {
        method,
        headers: { Origin: baseURL, cookie },
      }),
    );
    expect(response.status).toBe(200);

    return response.headers.get("clear-site-data");
  };

  const signIn = () =>
    client.exec(`
      insert into "user" (id, name, email) values ('alex', 'Alex', 'alex@example.test')
        on conflict do nothing;
      insert into session (id, token, user_id, expires_at)
        values ('session', '${token}', 'alex', now() + interval '1 day')
    `);

  test("stays while the Member is signed in and is cleared when they log out", async () => {
    await signIn();
    expect(await clearSiteDataOf("get-session", { method: "GET" })).toBeNull();
    expect(await clearSiteDataOf("sign-out", { method: "POST" })).toBe('"cache"');
  });

  test("is cleared when the session was ended elsewhere", async () => {
    await signIn();
    await client.exec("delete from session");
    expect(await clearSiteDataOf("get-session", { method: "GET" })).toBe('"cache"');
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
