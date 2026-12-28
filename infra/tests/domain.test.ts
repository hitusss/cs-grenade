import type { ResourceState } from "alchemy/State";

import * as Test from "@alchemy.run/test/Vitest";
import { assert } from "@effect/vitest";
import * as Alchemy from "alchemy";
import * as Interaction from "alchemy/Interaction";
import { Cause, ConfigProvider, Effect, Layer, Option } from "effect";

import { DomainProvider, stageDomain } from "../src/domain.ts";

type SavedRows = globalThis.Record<
  string,
  globalThis.Record<string, globalThis.Record<string, ResourceState>>
>;

const hosted = Test.make({ dev: false, stage: "prod", providers: DomainProvider });
const local = Test.make({ dev: true, stage: "prod", providers: DomainProvider });
const { test } = hosted;

const terminal = Interaction.makeNonInteractive();

const asking = (text: Interaction.Interaction["Service"]["prompt"]["text"]) =>
  Interaction.Interaction.of({ ...terminal, prompt: { ...terminal.prompt, text } });

const answers = (answer: string) => asking(() => Effect.succeed(answer));

const neverAsks = asking(() => Effect.die("The deploy asked for a domain."));

const stackOf = (setup: {
  readonly rows?: SavedRows;
  readonly configured?: string;
  readonly interaction?: Interaction.Interaction["Service"];
}) =>
  Alchemy.Stack(
    "DomainTest",
    { providers: DomainProvider, state: Alchemy.inMemoryState(setup.rows ?? {}) },
    Effect.map(stageDomain, (domain) => ({ domain: Option.getOrNull(domain) })).pipe(
      Effect.provide([
        Layer.succeed(Interaction.Interaction, setup.interaction ?? terminal),
        ConfigProvider.layer(ConfigProvider.fromUnknown({ APP_DOMAIN: setup.configured ?? "" })),
      ]),
    ),
  );

test(
  "the domain entered on the first deploy is kept without asking again",
  Effect.gen(function* () {
    const rows: SavedRows = {};
    const first = yield* hosted.deploy(
      stackOf({ rows, interaction: answers(" app.example.com ") }),
    );
    const second = yield* hosted.deploy(stackOf({ rows, interaction: neverAsks }));

    assert.strictEqual(first.domain, "app.example.com");
    assert.strictEqual(second.domain, "app.example.com");
  }),
);

test(
  "an empty answer keeps the workers.dev address without asking again",
  Effect.gen(function* () {
    const rows: SavedRows = {};
    const first = yield* hosted.deploy(stackOf({ rows, interaction: answers("") }));
    const second = yield* hosted.deploy(stackOf({ rows, interaction: neverAsks }));

    assert.isNull(first.domain);
    assert.isNull(second.domain);
  }),
);

test(
  "APP_DOMAIN skips the question and replaces the saved domain",
  Effect.gen(function* () {
    const rows: SavedRows = {};
    yield* hosted.deploy(stackOf({ rows, configured: "old.example.com", interaction: neverAsks }));
    yield* hosted.deploy(stackOf({ rows, configured: "new.example.com", interaction: neverAsks }));
    const kept = yield* hosted.deploy(stackOf({ rows, interaction: neverAsks }));

    assert.strictEqual(kept.domain, "new.example.com");
  }),
);

test(
  "APP_DOMAIN=none returns the app to its workers.dev address",
  Effect.gen(function* () {
    const rows: SavedRows = {};
    yield* hosted.deploy(stackOf({ rows, configured: "app.example.com" }));
    yield* hosted.deploy(stackOf({ rows, configured: "none" }));
    const kept = yield* hosted.deploy(stackOf({ rows, interaction: neverAsks }));

    assert.isNull(kept.domain);
  }),
);

test(
  "a deploy that cannot ask uses workers.dev, and the next one that can still asks",
  Effect.gen(function* () {
    const rows: SavedRows = {};
    const first = yield* hosted.deploy(stackOf({ rows }));
    const second = yield* hosted.deploy(stackOf({ rows, interaction: answers("app.example.com") }));

    assert.isNull(first.domain);
    assert.strictEqual(second.domain, "app.example.com");
  }),
);

test(
  "a URL is refused as a domain, both when asked and in APP_DOMAIN",
  Effect.gen(function* () {
    const url = "https://app.example.com/";
    const validates = asking(({ validate }) =>
      Effect.succeed(
        validate?.(url) === undefined ? "accepted.example.com" : "refused.example.com",
      ),
    );
    const asked = yield* hosted.deploy(stackOf({ interaction: validates }));
    const cause = yield* Effect.flip(Effect.sandbox(hosted.deploy(stackOf({ configured: url }))));

    assert.strictEqual(asked.domain, "refused.example.com");
    assert.include(Cause.pretty(cause), "The domain is not a lowercase hostname");
  }),
);

local.test(
  "a local run has no domain and never asks",
  Effect.gen(function* () {
    const { domain } = yield* local.deploy(
      stackOf({ configured: "app.example.com", interaction: neverAsks }),
    );

    assert.isNull(domain);
  }),
);
