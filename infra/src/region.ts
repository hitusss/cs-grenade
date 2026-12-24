import type { DurableObjectLocationHint } from "@alchemy.run/cloudflare/Workers";
import type { NeonRegion } from "@alchemy.run/neon";

import * as Alchemy from "alchemy";
import * as Interaction from "alchemy/Interaction";
import * as Provider from "alchemy/Provider";
import { State } from "alchemy/State";
import { Array, Config, ConfigProvider, Effect, Option, pipe, Record, Schema } from "effect";

import { isLocalRun } from "./stage.ts";

export type { NeonRegion };

export interface CloudflareRegion {
  readonly worker: `aws:${string}`;
  readonly zeroCache: DurableObjectLocationHint;
}

interface HostRegions {
  readonly label: string;
  readonly neonRegion: NeonRegion;
  readonly cloudflareRegion: CloudflareRegion;
}

// Neon's types still list its Azure regions, but it refuses new projects there.
const regions = {
  virginia: {
    label: "US East (N. Virginia)",
    neonRegion: "aws-us-east-1",
    cloudflareRegion: { worker: "aws:us-east-1", zeroCache: "enam" },
  },
  ohio: {
    label: "US East (Ohio)",
    neonRegion: "aws-us-east-2",
    cloudflareRegion: { worker: "aws:us-east-2", zeroCache: "enam" },
  },
  oregon: {
    label: "US West (Oregon)",
    neonRegion: "aws-us-west-2",
    cloudflareRegion: { worker: "aws:us-west-2", zeroCache: "wnam" },
  },
  frankfurt: {
    label: "Europe (Frankfurt)",
    neonRegion: "aws-eu-central-1",
    cloudflareRegion: { worker: "aws:eu-central-1", zeroCache: "weur" },
  },
  london: {
    label: "Europe (London)",
    neonRegion: "aws-eu-west-2",
    cloudflareRegion: { worker: "aws:eu-west-2", zeroCache: "weur" },
  },
  singapore: {
    label: "Asia Pacific (Singapore)",
    neonRegion: "aws-ap-southeast-1",
    cloudflareRegion: { worker: "aws:ap-southeast-1", zeroCache: "apac-se" },
  },
  sydney: {
    label: "Asia Pacific (Sydney)",
    neonRegion: "aws-ap-southeast-2",
    cloudflareRegion: { worker: "aws:ap-southeast-2", zeroCache: "oc" },
  },
  "sao-paulo": {
    label: "South America (São Paulo)",
    neonRegion: "aws-sa-east-1",
    cloudflareRegion: { worker: "aws:sa-east-1", zeroCache: "sam" },
  },
} satisfies globalThis.Record<string, HostRegions>;

type Region = keyof typeof regions;

const regionNames = Record.keys(regions);

const regionId = "Region";

type SavedRegion = Alchemy.Resource<"CSGrenade.Region", { region: Region }, { region: Region }>;

const SavedRegion = Alchemy.Resource<SavedRegion>("CSGrenade.Region");

export const RegionProvider = () =>
  Provider.succeed(SavedRegion, {
    reconcile: ({ news }) => Effect.succeed({ region: news.region }),
    read: ({ output }) => Effect.succeed(output),
    delete: () => Effect.void,
    list: () => Effect.succeed([]),
  });

const savedRow = Schema.Struct({ props: Schema.Struct({ region: Schema.Literals(regionNames) }) });

const savedRegion = Effect.gen(function* () {
  const { name, stage } = yield* Alchemy.Stack;
  const store = yield* Effect.serviceOption(State);
  const openState = yield* Effect.fromOption(store);
  const state = yield* openState;
  const row = yield* state.get({ stack: name, stage, fqn: regionId });
  const saved = yield* pipe(
    Option.fromUndefinedOr(row),
    Option.map((values) => Schema.decodeUnknownEffect(savedRow)(values)),
    Effect.transposeOption,
  );

  return Option.map(saved, ({ props }) => props.region);
}).pipe(Effect.orDie);

const askForRegion = Interaction.select({
  message:
    "Which region should the database, Server and zero-cache run in? This can't be changed later.",
  options: Array.map(regionNames, (region) => ({
    value: region,
    label: regions[region].label,
  })),
  searchable: true,
}).pipe(
  Effect.catchTags({
    NonInteractiveTerminal: (cause) =>
      Effect.fail(
        new Config.ConfigError(
          new ConfigProvider.SourceError({
            message: `Could not ask for the region because this terminal is not interactive. Set REGION to one of: ${Array.join(regionNames, ", ")}.`,
            cause,
          }),
        ),
      ),
    // A stack can only fail with ConfigError; Alchemy reports this defect as a cancelled deploy.
    TerminalCancelled: Effect.die,
  }),
);

const chosenRegion = Effect.gen(function* () {
  const saved = yield* savedRegion;
  if (Option.isSome(saved)) {
    return saved.value;
  }

  const configured = yield* Config.option(Config.Literals(regionNames, "REGION"));
  if (Option.isSome(configured)) {
    return configured.value;
  }

  return yield* askForRegion;
});

export const stageRegion = Effect.gen(function* () {
  const local = yield* isLocalRun;
  if (local) {
    return Option.none();
  }

  const region = yield* chosenRegion;
  yield* SavedRegion(regionId, { region });

  const { neonRegion, cloudflareRegion } = regions[region];

  return Option.some({ neonRegion, cloudflareRegion });
});
