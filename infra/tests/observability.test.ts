import * as Output from "alchemy/Output";
import * as Redacted from "effect/Redacted";
import { expect, test } from "vite-plus/test";

import { workerObservability } from "../src/observability.ts";

test("Cloudflare stores custom logs only for Workers without Axiom", () => {
  expect(workerObservability({})).toEqual({
    enabled: true,
    logs: { enabled: true, invocationLogs: false },
    traces: { enabled: false },
  });
  const dataset = { name: "test", url: "https://edge.test" };
  const bindings = {
    AXIOM: Output.literal({
      stage: "test",
      traceRatio: 1,
      logs: dataset,
      metrics: dataset,
      traces: dataset,
    }),
    AXIOM_INGEST_TOKEN: Output.literal(Redacted.make("test")),
  };
  expect(workerObservability(bindings)).toEqual({
    enabled: false,
    logs: { enabled: false, invocationLogs: false },
    traces: { enabled: false },
  });
});
