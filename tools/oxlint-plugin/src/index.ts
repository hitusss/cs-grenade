import { definePlugin } from "vite-plus/lint/plugins";

import { copyStyle } from "./copy-style.ts";
import { noInlineYield } from "./no-inline-yield.ts";
import { noNestedTernary } from "./no-nested-ternary.ts";
import { noSwitch } from "./no-switch.ts";
import { qualifyNativeGlobals } from "./qualify-native-globals.ts";
import { taggedErrorCarriesData } from "./tagged-error-carries-data.ts";

export default definePlugin({
  meta: { name: "cs-grenade" },
  rules: {
    "copy-style": copyStyle,
    "no-inline-yield": noInlineYield,
    "no-nested-ternary": noNestedTernary,
    "no-switch": noSwitch,
    "qualify-native-globals": qualifyNativeGlobals,
    "tagged-error-carries-data": taggedErrorCarriesData,
  },
});
