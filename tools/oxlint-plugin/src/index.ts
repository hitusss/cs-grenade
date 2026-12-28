import { definePlugin } from "vite-plus/lint/plugins";

import { blankLineBeforeReturn } from "./blank-line-before-return.ts";
import { noAmbientTimeOrRandomness } from "./no-ambient-time-or-randomness.ts";
import { noInlineYield } from "./no-inline-yield.ts";
import { noNestedTernary } from "./no-nested-ternary.ts";
import { noSwitch } from "./no-switch.ts";
import { qualifyNativeGlobals } from "./qualify-native-globals.ts";

export default definePlugin({
  meta: { name: "cs-grenade" },
  rules: {
    "blank-line-before-return": blankLineBeforeReturn,
    "no-ambient-time-or-randomness": noAmbientTimeOrRandomness,
    "no-inline-yield": noInlineYield,
    "no-nested-ternary": noNestedTernary,
    "no-switch": noSwitch,
    "qualify-native-globals": qualifyNativeGlobals,
  },
});
