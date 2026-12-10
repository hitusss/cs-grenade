import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { createAuth } from "@cs-grenade/auth";
import { Database } from "@cs-grenade/db";

export class AuthError extends Schema.TaggedError<AuthError, { readonly brand: unique symbol }>()(
  "AuthError",
  {
    cause: Schema.Defect(),
  },
) {}

export class Auth extends Context.Service<
  Auth,
  {
    readonly handler: (request: Request) => Promise<Response>;
    readonly userID: (headers: Headers) => Effect.Effect<Option.Option<string>, AuthError>;
  }
>()("@cs-grenade/server/features/auth/Auth") {
  static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const config = yield* Config.all({
        baseURL: Config.URL("BETTER_AUTH_URL"),
        secret: Config.Redacted("BETTER_AUTH_SECRET"),
        ownerSetupToken: Config.Redacted("OWNER_SETUP_TOKEN"),
        discordClientId: Config.String("DISCORD_CLIENT_ID"),
        discordClientSecret: Config.Redacted("DISCORD_CLIENT_SECRET"),
      });
      const auth = createAuth({
        database: yield* Database,
        baseURL: config.baseURL.origin,
        secret: Redacted.value(config.secret),
        ownerSetupToken: Redacted.value(config.ownerSetupToken),
        discord: {
          clientId: config.discordClientId,
          clientSecret: Redacted.value(config.discordClientSecret),
        },
      });

      const userID = Effect.fn("Auth.userID")(function* (headers: Headers) {
        const session = yield* Effect.tryPromise({
          try: () => auth.api.getSession({ headers }),
          catch: (cause) => new AuthError({ cause }),
        });
        return Option.fromNullishOr(session?.user.id);
      });

      return Auth.of({ handler: auth.handler, userID });
    }),
  );
}
