---
name: fake-effect-boundary-services
subject: >-
  Test layers that replace a service so the code under test runs without the
  outside world.
requirement: >-
  When Effect provides the service at the boundary (such as `HttpClient`,
  `FetchHttpClient.Fetch`, `Socket.WebSocketConstructor`, `KeyValueStore` or
  `FileSystem`), replace that service and run the project's own services
  built on it for real. Script what the far side sends and assert on what
  was sent; do not reimplement the far side (a simulated server, Worker or
  zero-cache) in the test.
applicability: >-
  Does not apply to tests that never run effects, such as tests of pure
  functions. If a project service provides the boundary service itself, give
  it a layer that requires it instead, so a test can supply the fake. Sync
  tests that run mutators and queries against a real Postgres, such as
  PGlite, use the real database rather than a fake.
purpose: >-
  Wrappers, codecs and connection handling are where integration bugs live,
  and a stub of the project's own service skips them. Effect's boundary
  services are small and made to be replaced, so the fake stays dumb, while a
  rebuilt far side is a second implementation that still bypasses the
  transport.
---

```ts
// Instead of: stubbing the project's ApiClient and simulating the server behind it
const api = ApiClient.of({ media: { upload: () => Effect.succeed({ id: nextId() }) }, … });

// Write: the real ApiClient over a fake fetch
export const upload = vi.fn<typeof fetch>();

export const uploadLayer = ApiClient.layer.pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(Layer.succeed(FetchHttpClient.Fetch, upload)),
);

upload.mockResolvedValueOnce(Response.json({ id: mediaId(1) }));
// … run the code under test with uploadLayer, then assert on upload.mock.calls
```

Keep the fake to the boundary's own interface: return scripted responses, record what goes out.
Test the far side's logic in its own tests (`apps/server/tests`), and check that both sides agree
in one real client/server test.
