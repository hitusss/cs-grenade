import { definePlugin } from "vite-plus/lint/plugins";

import { blankLines } from "./blank-lines.ts";
import { copyStyle } from "./copy-style.ts";
import { functionStyle } from "./function-style.ts";
import { noInlineYield } from "./no-inline-yield.ts";
import { noNestedTernary } from "./no-nested-ternary.ts";
import { noSwitch } from "./no-switch.ts";
import { qualifyNativeGlobals } from "./qualify-native-globals.ts";
import { readonlyOptions } from "./readonly-options.ts";
import { spanName } from "./span-name.ts";
import { taggedErrorCarriesData } from "./tagged-error-carries-data.ts";

export default definePlugin({
  meta: { name: "cs-grenade" },
  rules: {
    "blank-lines": blankLines,
    "copy-style": copyStyle,
    "function-style": functionStyle,
    "no-inline-yield": noInlineYield,
    "no-nested-ternary": noNestedTernary,
    "no-switch": noSwitch,
    "qualify-native-globals": qualifyNativeGlobals,
    "readonly-options": readonlyOptions,
    "span-name": spanName,
    "tagged-error-carries-data": taggedErrorCarriesData,
  },
});
