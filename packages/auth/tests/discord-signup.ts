import type { Admission } from "@cs-grenade/contracts/auth";
import type { createAuth } from "../src/index.ts";

import { Array, Context, pipe, Schema } from "effect";
import { vi } from "vite-plus/test";

export const authOptions = {
  baseURL: "https://team.example.test",
  secret: "test-only-secret-851e15991b61d110fbcbdebfc3d2d269",
  ownerSetupToken: "test-only-setup-token",
  discord: { clientId: "discord-test-client", clientSecret: "discord-test-secret" },
  effectContext: Context.empty(),
};

const discordIds = new globalThis.Map<string, string>();

export const discordIdOf = (name: string) => {
  const id =
    discordIds.get(name) ??
    globalThis.String(1_000_000_000_000_000n + globalThis.BigInt(discordIds.size));
  discordIds.set(name, id);

  return id;
};

export const mockDiscord = () => {
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new globalThis.Request(input, init);
    if (request.url.startsWith("https://discord.com/api/oauth2/token")) {
      const code = new URLSearchParams(await request.text()).get("code");

      return Response.json({ access_token: code, token_type: "Bearer", expires_in: 600 });
    }

    if (decodeURIComponent(request.url).startsWith("https://discord.com/api/users/@me")) {
      const name = request.headers.get("authorization")?.replace(/^Bearer /, "");
      if (!name) {
        throw new Error("Missing Discord token");
      }

      return Response.json({
        id: discordIdOf(name),
        username: name,
        global_name: name,
        email: `${name}@discord.test`,
        verified: true,
        avatar: null,
        discriminator: "0",
      });
    }

    return realFetch(request);
  });
};

export const discordSignup =
  ({ handler }: Pick<ReturnType<typeof createAuth>, "handler">) =>
  async (
    name: string,
    admission: Admission | { readonly kind: "setup"; readonly token?: never },
    { requestSignUp = true }: { readonly requestSignUp?: boolean } = {},
  ): Promise<URL> => {
    const { baseURL } = authOptions;
    const signIn = await handler(
      new globalThis.Request(`${baseURL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: baseURL },
        body: JSON.stringify({
          provider: "discord",
          requestSignUp,
          additionalData: { admission },
          callbackURL: "/",
          errorCallbackURL: "/failed",
        }),
      }),
    );
    const { url } = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))(
      await signIn.json(),
    );
    const state = new URL(url).searchParams.get("state") ?? "";
    const cookie = pipe(
      signIn.headers.getSetCookie(),
      Array.map((header) => header.split(";", 1)[0] ?? ""),
      Array.join("; "),
    );
    const callback = await handler(
      new globalThis.Request(
        `${baseURL}/api/auth/callback/discord?code=${encodeURIComponent(name)}&state=${state}`,
        {
          headers: { cookie },
        },
      ),
    );
    const location = callback.headers.get("location");
    if (!location) {
      throw new Error(`Missing Discord callback redirect: ${callback.status}`);
    }

    return new URL(location, baseURL);
  };
