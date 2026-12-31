/// <reference types="@cloudflare/workers-types" />

import { DurableObject } from "cloudflare:workers";
import { ConfigProvider, Effect, Option, Record, Struct } from "effect";

import {
  requestFields,
  runRequest,
  runWorker,
  telemetryKeys,
  workerTelemetry,
  type TelemetryBindings,
} from "@cs-grenade/observability";
import { errorCodeAttributesOf } from "@cs-grenade/observability/error-code";

import { containerKeys } from "./container-env.ts";
import { zeroCache } from "./telemetry-names.ts";
import { ZeroCacheError, zeroCacheFailureMessages } from "./zero-cache-errors.ts";
import { ZeroCacheProxy } from "./zero-cache-proxy.ts";

export interface ZeroCacheBindings
  extends TelemetryBindings, globalThis.Record<(typeof containerKeys)[number], string> {}

const telemetry = workerTelemetry("zero-cache", {
  operations: Record.values(zeroCache.operations),
  messages: Record.values(zeroCache.messages),
  fields: Record.values(zeroCache.fields),
  metrics: Record.values(zeroCache.metrics),
  failureMessages: zeroCacheFailureMessages,
  errors: {
    ...Record.map(zeroCacheFailureMessages, () => "sync" as const),
    [ZeroCacheError.identifier]: "sync",
    ConfigError: "configuration",
  },
});

export class ZeroCache extends DurableObject<ZeroCacheBindings> {
  private readonly connections = new ZeroCacheProxy((work) => {
    const provider = ConfigProvider.fromUnknown(
      Struct.pick(this.env, [...containerKeys, ...telemetryKeys]),
    );
    this.ctx.waitUntil(
      runWorker(telemetry, {
        env: this.env,
        lifetime: this.ctx,
        program: Effect.provideService(work, ConfigProvider.ConfigProvider, provider),
      }),
    );
  });

  constructor(ctx: DurableObjectState, env: ZeroCacheBindings) {
    super(ctx, env);

    const container = Option.fromNullishOr(ctx.container);
    if (Option.isSome(container)) {
      this.connections.renewIdleTimeout(container.value);
    }
  }

  override fetch(request: globalThis.Request): Promise<Response> {
    return runRequest(telemetry, {
      env: this.env,
      lifetime: this.ctx,
      request,
      route: "/api/sync/:version/connect",
      handle: () =>
        Effect.gen({ self: this }, function* () {
          const container = Option.fromNullishOr(this.ctx.container);
          if (Option.isSome(container)) {
            const coldStart = yield* this.connections.isColdStart(container.value);
            yield* Effect.annotateCurrentSpan(zeroCache.fields.coldStart, coldStart);
          }

          return yield* this.connections.connect(request, container);
        }).pipe(
          Effect.tapErrorTag("ZeroCacheError", ({ reason }) =>
            Effect.annotateCurrentSpan({
              [requestFields.errorType]: reason._tag,
              ...errorCodeAttributesOf(reason),
            }),
          ),
        ),
    });
  }
}
