import { join } from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";

import { workerObservability, type ObservabilityBindings } from "./observability.ts";

export const originOf = (url: string | undefined) => {
  if (url === undefined) throw new Error("The Web Worker has no public URL");
  return new URL(url).origin;
};

export const WebSite = Effect.fn("WebSite")(function* (props: {
  telemetry: ObservabilityBindings;
  server: Cloudflare.Worker;
  devPort: number;
  name: string | undefined;
}) {
  return yield* Cloudflare.Website.Vite("Web", {
    ...(props.name ? { name: props.name } : {}),
    rootDir: join(import.meta.dirname, "../../apps/web"),
    main: "./src/worker.ts",
    dev: { port: props.devPort, strictPort: true },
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
