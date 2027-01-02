/// <reference types="@cloudflare/workers-types" />

import type { TelemetryBindings } from "@cs-grenade/observability";

import { DurableObject } from "cloudflare:workers";
import { ConfigProvider, Effect, Option, Record, Struct } from "effect";

import {
  runRequest,
  runWorker,
  stopOnDisconnect,
  syncConnectRoute,
  telemetryKeys,
} from "@cs-grenade/observability";
import { failureAttributesOf, workerTelemetry } from "@cs-grenade/observability/policy";

import { containerKeys } from "./container-env.ts";
import { zeroCache } from "./telemetry-names.ts";
import { ZeroCacheError } from "./zero-cache-errors.ts";
import { ZeroCacheProxy } from "./zero-cache-proxy.ts";

export interface ZeroCacheBindings
  extends TelemetryBindings, globalThis.Record<(typeof containerKeys)[number], string> {}

const telemetry = workerTelemetry("zero-cache", {
  messages: Record.values(zeroCache.messages),
  fields: Record.values(zeroCache.fields),
  metrics: Record.values(zeroCache.metrics),
  failureMessages: zeroCache.failureMessages,
  errors: {
    ...Record.map(zeroCache.failureMessages, () => "sync" as const),
    [ZeroCacheError.identifier]: "sync",
    ConfigError: "configuration",
  },
  expectedSlow: new globalThis.Set([`GET ${syncConnectRoute}`]),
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
      route: syncConnectRoute,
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
            Effect.annotateCurrentSpan(failureAttributesOf(reason)),
          ),
          stopOnDisconnect(request),
        ),
    });
  }
}
