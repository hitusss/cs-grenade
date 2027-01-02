import type { ObservabilityBindings } from "./observability.ts";

import { join } from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Data, Effect, Option } from "effect";

import { workerObservability } from "./observability.ts";

class WebWorkerUrlMissing extends Data.TaggedError("WebWorkerUrlMissing") {
  override get message() {
    return "The Web Worker has no public URL. Check the Web Worker routes and workers.dev settings.";
  }
}

export const originOf = (url: string | undefined) => {
  if (url === undefined) {
    throw new WebWorkerUrlMissing();
  }

  return new URL(url).origin;
};

export const WebSite = Effect.fn("WebSite")(function* (props: {
  readonly telemetry: ObservabilityBindings;
  readonly server: Cloudflare.Worker;
  readonly developmentPort: number;
  readonly workerName: Option.Option<string>;
  readonly domain: Option.Option<string>;
}) {
  return yield* Cloudflare.Website.Vite("Web", {
    ...Option.match(props.workerName, { onNone: () => ({}), onSome: (name) => ({ name }) }),
    domain: Option.getOrNull(props.domain),
    workersDev: Option.isNone(props.domain),
    rootDir: join(import.meta.dirname, "../../apps/web"),
    main: "./src/worker.ts",
    dev: { port: props.developmentPort, strictPort: true },
    assets: { runWorkerFirst: ["/api/*"] },
    observability: workerObservability,
    env: {
      SERVER: props.server,
      ...props.telemetry,
      BROWSER_LIMIT: Cloudflare.Workers.RateLimit("BROWSER_LIMIT", {
        namespaceId: 6101,
        simple: { limit: 60, period: 60 },
      }),
    },
  });
});
