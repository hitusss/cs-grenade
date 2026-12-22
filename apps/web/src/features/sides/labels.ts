import type { Side } from "@cs-grenade/contracts/sides";

export const sideLabels: globalThis.Record<Side, string> = {
  any: "Any",
  ct: "CT",
  t: "T",
};

export const sideNames: globalThis.Record<Side, string> = { any: "Any Side", ct: "CT", t: "T" };
