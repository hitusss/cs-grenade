import type { mutators } from "../mutators.ts";

import { Array, Record } from "effect";

type Feature = Exclude<keyof typeof mutators, "~">;

const rankDependence = {
  roles: true,
  members: true,
  invites: true,
  ownership: true,
  maps: false,
  grenadeLineups: false,
  tactics: false,
} satisfies globalThis.Record<Feature, boolean>;

const rankDependentFeatures = Record.keys(Record.filter(rankDependence, (depends) => depends));

export const dependsOnRanks = (mutatorName: string): boolean =>
  Array.some(rankDependentFeatures, (feature) => mutatorName.startsWith(`${feature}.`));
