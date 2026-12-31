import { definePlugin } from "vite-plus/lint/plugins";

import { blankLineBeforeReturn } from "./blank-line-before-return.ts";
import { copyStyle } from "./copy-style.ts";
import { errorMessageWording } from "./error-message-wording.ts";
import { noAmbientTimeOrRandomness } from "./no-ambient-time-or-randomness.ts";
import { noInlineYield } from "./no-inline-yield.ts";
import { noNestedTernary } from "./no-nested-ternary.ts";
import { noSwitch } from "./no-switch.ts";
import { qualifyNativeGlobals } from "./qualify-native-globals.ts";
import { taggedErrorCarriesData } from "./tagged-error-carries-data.ts";

export default definePlugin({
  meta: { name: "cs-grenade" },
  rules: {
    "blank-line-before-return": blankLineBeforeReturn,
    "copy-style": copyStyle,
    "error-message-wording": errorMessageWording,
    "no-ambient-time-or-randomness": noAmbientTimeOrRandomness,
    "no-inline-yield": noInlineYield,
    "no-nested-ternary": noNestedTernary,
    "no-switch": noSwitch,
    "qualify-native-globals": qualifyNativeGlobals,
    "tagged-error-carries-data": taggedErrorCarriesData,
  },
});
