import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { buffer } from "node:stream/consumers";
import * as Axiom from "@alchemy.run/axiom";
import { Array, Effect, Layer, Option, Queue, Redacted, Schema } from "effect";
import { FetchHttpClient } from "effect/http";

const Resource = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.String,
    description: Schema.optionalKey(Schema.String),
    kind: Schema.optionalKey(Schema.String),
    datasetCapabilities: Schema.optionalKey(Schema.Unknown),
    orgCapabilities: Schema.optionalKey(Schema.Unknown),
  }),
);
type Resource = typeof Resource.Type;

const DashboardCreation = Schema.fromJsonString(
  Schema.Struct({ dashboard: Schema.Record(Schema.String, Schema.Json) }),
);

export async function localAxiom() {
  const creations: { path: string; body: Resource }[] = [];
  const dashboards: globalThis.Record<string, Schema.Json>[] = [];
  const requests: { path: string; headers: IncomingHttpHeaders; body: Buffer }[] = [];
  const received = Effect.runSync(Queue.sliding<void>(1));
  const waitFor = Effect.fn("LocalAxiom.waitFor")(function* (ready: () => boolean) {
    while (!ready()) {
      yield* Queue.take(received);
    }
  }, Effect.timeout("5 seconds"));

  // Worker processes send OTLP over the network, outside the test's Effect context.
  const server = createServer(async (req, res) => {
    const path = req.url ?? "";
    if (!path.startsWith("/v1/")) {
      res.writeHead(404).end();
      return;
    }

    const body = await buffer(req);
    requests.push({ path, headers: req.headers, body });
    Queue.offerUnsafe(received, undefined);
    res.writeHead(200, { "content-type": "application/x-protobuf" }).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("The OTLP test listener has no TCP port. Check loopback access on 127.0.0.1.");
  }

  const apiBaseUrl = `http://127.0.0.1:${address.port}`;
  const creationAt = (path: string) => Array.findFirst(creations, (entry) => entry.path === path);
  const reply = (item: Resource) =>
    Response.json({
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
    });

  const transport = Layer.succeed(FetchHttpClient.Fetch, async (input, init) => {
    const url = new URL(input instanceof globalThis.Request ? input.url : input);
    if (url.origin !== apiBaseUrl || url.pathname.startsWith("/v1/")) {
      return fetch(input, init);
    }

    const request = new globalThis.Request(input, init);
    if (request.headers.get("authorization") !== "Bearer deploy-only") {
      return Response.json({}, { status: 403 });
    }

    if (request.method === "DELETE") {
      return new Response(null, { status: 204 });
    }

    if (request.method === "POST" && url.pathname === "/v2/dashboards") {
      const { dashboard } = Schema.decodeSync(DashboardCreation)(await request.text());
      dashboards.push(dashboard);

      return Response.json({
        status: "created",
        dashboard: { dashboard, uid: "dashboard", id: "1", type: "managed", labelIds: [] },
      });
    }

    if (request.method === "POST") {
      const body = Schema.decodeSync(Resource)(await request.text());
      creations.push({ path: `${url.pathname}/${body.name}`, body });

      return reply(body);
    } else {
      return Option.match(creationAt(url.pathname), {
        onNone: () =>
          Response.json(
            {
              message:
                "The requested Axiom test resource has not been created. Check the resource name in the test stack.",
            },
            { status: 404 },
          ),
        onSome: ({ body }) => reply(body),
      });
    }
  });

  const credentials = Layer.succeed(
    Axiom.Credentials,
    Effect.succeed({ apiBaseUrl, apiKey: Redacted.make("deploy-only") }),
  );

  return {
    creationAt,
    dashboards,
    requests,
    credentials,
    transport,
    waitFor,
    close: () => server.close(),
  };
}
