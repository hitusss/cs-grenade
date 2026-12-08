import { drizzle } from "drizzle-orm/node-postgres";
import { describe, expect, test } from "vite-plus/test";

import { createAuth } from "../src/index.ts";

const baseURL = "https://team.example.test";
const auth = createAuth({
  database: drizzle.mock(),
  baseURL,
  secret: "test-only-secret-851e15991b61d110fbcbdebfc3d2d269",
  discord: {
    clientId: "discord-test-client",
    clientSecret: "discord-test-secret",
  },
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

  test("configures only Discord with ordinary signup disabled", async () => {
    const context = await auth.$context;

    expect(context.socialProviders.map((provider) => provider.id)).toEqual(["discord"]);
    expect(context.socialProviders[0]?.options?.disableSignUp).toBe(true);
  });
});
