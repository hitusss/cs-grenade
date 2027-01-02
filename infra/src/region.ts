import type { DurableObjectLocationHint } from "@alchemy.run/cloudflare/Workers";
import type { NeonRegion } from "@alchemy.run/neon";

import * as Alchemy from "alchemy";
import * as Interaction from "alchemy/Interaction";
import * as Provider from "alchemy/Provider";
import { Array, Config, ConfigProvider, Effect, Option, Record, Schema } from "effect";

import { cancelDeploy } from "./cancel-deploy.ts";
import { findSavedAnswer } from "./find-saved-answer.ts";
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

// Alchemy's Neon types still list Azure regions, but Neon refuses new projects there.
// https://neon.com/docs/introduction/regions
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

const regionNames = Record.keys(regions);

const regionId = "Region";

const RegionAnswer = Schema.Struct({ region: Schema.Literals(regionNames) });
type RegionAnswer = typeof RegionAnswer.Type;

type SavedRegion = Alchemy.Resource<"CSGrenade.Region", RegionAnswer, RegionAnswer>;

const SavedRegion = Alchemy.Resource<SavedRegion>("CSGrenade.Region");

export const RegionProvider = Provider.succeed(SavedRegion, {
  reconcile: ({ news }) => Effect.succeed({ region: news.region }),
  read: ({ output }) => Effect.succeed(output),
  delete: () => Effect.void,
  list: () => Effect.succeed([]),
});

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
            message: `Could not ask for the region because this terminal isn't interactive. Set REGION to one of: ${Array.join(regionNames, ", ")}.`,
            cause,
          }),
        ),
      ),
    TerminalCancelled: cancelDeploy,
  }),
);

const chosenRegion = Effect.gen(function* () {
  const saved = yield* findSavedAnswer(regionId, RegionAnswer);
  if (Option.isSome(saved)) {
    return saved.value.region;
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
