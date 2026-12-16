import { Context, Effect, Exit, Layer, Metric, Option, Redacted, Schema } from "effect";

import { createAuth } from "@cs-grenade/auth";
import { UserId } from "@cs-grenade/contracts/auth";
import { Database } from "@cs-grenade/db";
import { outcomeField, outcomeOf } from "@cs-grenade/observability/outcome";

import { AppOrigin, authConfig } from "@/config";
import { observeOperation } from "@/operation-telemetry";
import { fields, messages, metrics, operations } from "@/telemetry-names";

const sessions = Metric.counter(metrics.authSessions, { incremental: true });

export class AuthError extends Schema.TaggedError<AuthError, { readonly brand: unique symbol }>()(
  "AuthError",
  {
    operation: Schema.String,
    cause: Schema.Defect(),
  },
) {}

export class Auth extends Context.Service<
  Auth,
  {
    readonly handler: (request: Request) => Promise<Response>;
    readonly userID: (headers: Headers) => Effect.Effect<Option.Option<UserId>, AuthError>;
  }
>()("@cs-grenade/server/features/auth/Auth") {
  static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const config = yield* authConfig;
      const effectContext = yield* Effect.context<never>();
      const runFork = Effect.runForkWith(effectContext);
      const auth = createAuth({
        effectContext,
        onError: () => runFork(Effect.logError(messages.authError)),
        database: yield* Database,
        baseURL: (yield* AppOrigin).origin,
        secret: Redacted.value(config.BETTER_AUTH_SECRET),
        ownerSetupToken: Redacted.value(config.OWNER_SETUP_TOKEN),
        discord: {
          clientId: config.DISCORD_CLIENT_ID,
          clientSecret: Redacted.value(config.DISCORD_CLIENT_SECRET),
        },
      });

      const userID = Effect.fn(operations.session)(
        function* (headers: Headers) {
          const session = yield* Effect.tryPromise({
            try: () => auth.api.getSession({ headers }),
            catch: (cause) => new AuthError({ operation: operations.session, cause }),
          }).pipe(observeOperation(operations.session));
          if (session === null) return Option.none();
          const id = yield* UserId.makeEffect(session.user.id).pipe(
            Effect.mapError((cause) => new AuthError({ operation: "Auth.decodeUserId", cause })),
          );
          return Option.some(id);
        },
        Effect.onExit((exit) => {
          const attributes = Exit.isSuccess(exit)
            ? {
                [outcomeField]: outcomeOf(exit),
                [fields.authSession]: Option.isSome(exit.value) ? "signed_in" : "signed_out",
              }
            : { [outcomeField]: outcomeOf(exit) };
          return Metric.update(Metric.withAttributes(sessions, attributes), 1);
        }),
      );

      return Auth.of({ handler: auth.handler, userID });
    }),
  );
}
