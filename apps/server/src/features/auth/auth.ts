import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { createAuth } from "@cs-grenade/auth";
import { Database } from "@cs-grenade/db";

import { authConfig } from "../../config.ts";
import { messages, operations } from "../../telemetry-names.ts";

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
      const config = yield* authConfig;
      const runFork = Effect.runForkWith(yield* Effect.context<never>());
      const auth = createAuth({
        onError: () => runFork(Effect.logError(messages.authError)),
        database: yield* Database,
        baseURL: config.BETTER_AUTH_URL.origin,
        secret: Redacted.value(config.BETTER_AUTH_SECRET),
        ownerSetupToken: Redacted.value(config.OWNER_SETUP_TOKEN),
        discord: {
          clientId: config.DISCORD_CLIENT_ID,
          clientSecret: Redacted.value(config.DISCORD_CLIENT_SECRET),
        },
      });

      const userID = Effect.fn(operations.session)(function* (headers: Headers) {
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
