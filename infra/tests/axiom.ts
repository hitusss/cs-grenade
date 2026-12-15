import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { buffer } from "node:stream/consumers";
import * as Axiom from "@alchemy.run/axiom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

const resource = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.String,
    description: Schema.optionalKey(Schema.String),
    kind: Schema.optionalKey(Schema.String),
    datasetCapabilities: Schema.optionalKey(Schema.Unknown),
    orgCapabilities: Schema.optionalKey(Schema.Unknown),
  }),
);

export async function localAxiom() {
  const resources = new Map<string, typeof resource.Type>();
  const requests: Array<{ path: string; headers: IncomingHttpHeaders; body: Buffer }> = [];
  const received = Effect.runSync(Queue.sliding<void>(1));
  const waitFor = Effect.fn("LocalAxiom.waitFor")(function* (ready: () => boolean) {
    while (!ready()) yield* Queue.take(received);
  }, Effect.timeout("5 seconds"));
  const server = createServer(async (req, res) => {
    const path = req.url ?? "";
    const body = await buffer(req);
    if (path.startsWith("/v1/")) {
      requests.push({ path, headers: req.headers, body });
      Queue.offerUnsafe(received, undefined);
      res.writeHead(200, { "content-type": "application/x-protobuf" }).end();
      return;
    }
    res.setHeader("content-type", "application/json");
    if (req.headers.authorization !== "Bearer deploy-only") {
      res.writeHead(403).end("{}");
      return;
    }
    if (req.method === "DELETE") {
      resources.delete(path);
      res.writeHead(204).end();
      return;
    }
    const create = req.method === "POST";
    const item = create ? Schema.decodeUnknownSync(resource)(body.toString()) : resources.get(path);
    if (!item) {
      res.writeHead(404).end(JSON.stringify({ message: "Not found" }));
      return;
    }
    if (create) resources.set(`${path}/${item.name}`, item);
    res.end(
      JSON.stringify({
        ...item,
        id: item.name,
        created: "2026-01-01",
        updatedAt: "2026-01-01",
        who: "test",
        labelIds: [],
        labelNames: [],
        edgeDeployment: "test",
        edgeDeploymentUrl: apiBaseUrl,
        orgCapabilities: {},
        token: "ingest-only",
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  const apiBaseUrl = `http://127.0.0.1:${address.port}`;
  const credentials = Layer.succeed(
    Axiom.Credentials,
    Effect.succeed({ apiBaseUrl, apiKey: Redacted.make("deploy-only") }),
  );
  return { resources, requests, credentials, waitFor, close: () => server.close() };
}
