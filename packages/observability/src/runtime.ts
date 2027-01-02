import type { HttpClient } from "effect/http";
import type { TelemetryBindings } from "./config.ts";
import type { WorkerTelemetry } from "./policy.ts";
import type { RequestHandler } from "./request.ts";

import {
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  Metric,
  Option,
  Redacted,
  Scope,
} from "effect";
import { SecureRandom } from "effect/crypto";
import { FetchHttpClient } from "effect/http";

import { telemetryConfig } from "./config.ts";
import { exportDeadline, exporters, reportExportIssue } from "./exporters.ts";
import { fallbackLogger } from "./fallback.ts";
import { observeRequest } from "./request.ts";

export interface Lifetime {
  waitUntil(promise: Promise<unknown>): void;
}

const localContext = (telemetry: WorkerTelemetry) =>
  Context.add(
    Context.make(Metric.MetricRegistry, new globalThis.Map()),
    Logger.CurrentLoggers,
    new globalThis.Set([fallbackLogger(telemetry)]),
  );

interface WorkerBindings {
  readonly env: TelemetryBindings;
  readonly lifetime: Lifetime;
}

interface WorkerContextOptions extends WorkerBindings {
  readonly transport: Layer.Layer<HttpClient.HttpClient>;
}

const workerContext = Effect.fnUntraced(function* (
  telemetry: WorkerTelemetry,
  { env, lifetime, transport }: WorkerContextOptions,
) {
  const invalidSettings = () =>
    Effect.sync(() => {
      reportExportIssue(telemetry, {
        stage: Option.none(),
        signal: "unknown",
        issue: "initialization",
      });

      return Option.none();
    });

  const settings = yield* telemetryConfig(env).pipe(
    Effect.asSome,
    Effect.catchTag("ConfigError", invalidSettings),
    Effect.catchDefect(invalidSettings),
  );
  if (Option.isNone(settings)) {
    return localContext(telemetry);
  }

  const { AXIOM: config, AXIOM_INGEST_TOKEN: token, CF_VERSION_METADATA: version } = settings.value;
  if (!config) {
    return localContext(telemetry);
  }

  const stage = Option.some(config.stage);
  if (!token || Redacted.value(token) === "") {
    reportExportIssue(telemetry, { stage, signal: "unknown", issue: "missing_token" });

    return localContext(telemetry);
  }

  const scope = yield* Scope.make("parallel");
  const context = yield* Effect.context<never>();
  const run = Effect.runPromiseWith(context);
  const flush = Effect.gen(function* () {
    const closing = yield* Effect.forkDetach(Scope.close(scope, Exit.void));
    const exported = yield* Effect.timeoutOption(Fiber.join(closing), exportDeadline);
    if (Option.isNone(exported)) {
      reportExportIssue(telemetry, { stage, signal: "unknown", issue: "export_timed_out" });
    }
  });
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      lifetime.waitUntil(run(flush));
    }),
  );

  return yield* Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom;
    const instanceId = yield* random.uuidV4();

    const layer = exporters(telemetry, {
      config,
      token,
      version: Option.fromNullishOr(version?.id),
      instanceId,
      transport,
    });

    return yield* Layer.buildWithScope(layer, scope);
  }).pipe(
    Effect.provide(SecureRandom.layerWebCrypto),
    Effect.catchDefect(() =>
      Effect.sync(() => {
        reportExportIssue(telemetry, { stage, signal: "unknown", issue: "initialization" });

        return localContext(telemetry);
      }),
    ),
  );
});

export const makeWorkerRuntime = (transport: Layer.Layer<HttpClient.HttpClient>) => {
  const runWorker = <A, E>(
    telemetry: WorkerTelemetry,
    { env, lifetime, program }: WorkerBindings & { readonly program: Effect.Effect<A, E> },
  ) => {
    const running = Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const context = yield* workerContext(telemetry, { env, lifetime, transport });

          return yield* Effect.provideContext(program, context);
        }),
      ),
    );
    lifetime.waitUntil(globalThis.Promise.allSettled([running]));

    return running;
  };

  const runRequest = <A extends { status: number }, E>(
    telemetry: WorkerTelemetry,
    options: WorkerBindings & RequestHandler<A, E>,
  ) =>
    runWorker(telemetry, {
      env: options.env,
      lifetime: options.lifetime,
      program: observeRequest(telemetry, options),
    });

  return { runWorker, runRequest };
};

export const { runWorker, runRequest } = makeWorkerRuntime(FetchHttpClient.layer);
