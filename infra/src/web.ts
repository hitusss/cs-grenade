import { join } from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";

export const WebSite = Effect.fn("WebSite")(function* (props: {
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
    env: { SERVER: props.server },
  });
});
