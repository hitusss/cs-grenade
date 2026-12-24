import type { ResourceState } from "alchemy/State";

import * as Test from "@alchemy.run/test/Vitest";
import { assert } from "@effect/vitest";
import * as Alchemy from "alchemy";
import * as Interaction from "alchemy/Interaction";
import { Array, Cause, ConfigProvider, Effect, Layer, Option, Record } from "effect";

import { RegionProvider, stageRegion } from "../src/region.ts";

type SavedRows = globalThis.Record<
  string,
  globalThis.Record<string, globalThis.Record<string, ResourceState>>
>;

const hosted = Test.make({ dev: false, stage: "prod", providers: RegionProvider() });
const local = Test.make({ dev: true, stage: "prod", providers: RegionProvider() });
const { test } = hosted;

const sydney = {
  neonRegion: "aws-ap-southeast-2",
  cloudflareRegion: { worker: "aws:ap-southeast-2", zeroCache: "oc" },
};

const terminal = Interaction.makeNonInteractive();

const answering = (select: Interaction.Interaction["Service"]["prompt"]["select"]) =>
  Interaction.Interaction.of({ ...terminal, prompt: { ...terminal.prompt, select } });

const picksSydney = answering(({ options }) =>
  Array.findFirst(options, ({ label }) => label.includes("Sydney")).pipe(
    Effect.fromOption,
    Effect.map(({ value }) => value),
    Effect.orDie,
  ),
);

const cancels = answering(() => Effect.fail(new Interaction.TerminalCancelled()));

const stackOf = (setup: {
  readonly rows?: SavedRows;
  readonly configured?: string;
  readonly interaction?: Interaction.Interaction["Service"];
}) =>
  Alchemy.Stack(
    "RegionTest",
    { providers: RegionProvider(), state: Alchemy.inMemoryState(setup.rows ?? {}) },
    Effect.map(stageRegion, (region) => ({ region: Option.getOrNull(region) })).pipe(
      Effect.provide([
        Layer.succeed(Interaction.Interaction, setup.interaction ?? terminal),
        ConfigProvider.layer(ConfigProvider.fromUnknown({ REGION: setup.configured ?? "" })),
      ]),
    ),
  );

test(
  "the region picked on the first deploy is kept without asking again",
  Effect.gen(function* () {
    const rows: SavedRows = {};
    const first = yield* hosted.deploy(stackOf({ rows, interaction: picksSydney }));
    const second = yield* hosted.deploy(stackOf({ rows, configured: "virginia" }));

    assert.deepStrictEqual(first.region, sydney);
    assert.deepStrictEqual(second.region, sydney);
  }),
);

test(
  "REGION skips the question, and each region keeps the Neon region its database was created in",
  Effect.gen(function* () {
    const neonRegions = {
      virginia: "aws-us-east-1",
      ohio: "aws-us-east-2",
      oregon: "aws-us-west-2",
      frankfurt: "aws-eu-central-1",
      london: "aws-eu-west-2",
      singapore: "aws-ap-southeast-1",
      sydney: "aws-ap-southeast-2",
      "sao-paulo": "aws-sa-east-1",
    };
    for (const [configured, neonRegion] of Record.toEntries(neonRegions)) {
      const { region } = yield* hosted.deploy(stackOf({ configured }));

      assert.strictEqual(region?.neonRegion, neonRegion);
    }
  }),
);

test(
  "a first deploy that cannot ask names the setting to use",
  Effect.gen(function* () {
    const cause = yield* Effect.flip(Effect.sandbox(hosted.deploy(stackOf({}))));

    assert.include(Cause.pretty(cause), "Set REGION to one of: virginia");
  }),
);

test(
  "an unknown REGION is refused",
  Effect.gen(function* () {
    const cause = yield* Effect.flip(
      Effect.sandbox(hosted.deploy(stackOf({ configured: "azure-gwc" }))),
    );

    assert.include(Cause.pretty(cause), "REGION");
  }),
);

test(
  "dismissing the question cancels the deploy",
  Effect.gen(function* () {
    const cause = yield* Effect.flip(
      Effect.sandbox(hosted.deploy(stackOf({ interaction: cancels }))),
    );

    assert.instanceOf(Cause.squash(cause), Interaction.TerminalCancelled);
  }),
);

local.test(
  "a local run has no region and never asks",
  Effect.gen(function* () {
    const { region } = yield* local.deploy(stackOf({ configured: "virginia" }));

    assert.isNull(region);
  }),
);
