import type { TraitsConfig } from "traits";

import { Layer } from "effect";

import { layerPiDecisionModel } from "./pi-decision-model.ts";
import { layerPiLanguageModel } from "./pi-language-model.ts";
import { PiModelRuntime } from "./pi-model-runtime.ts";

export default {
  excludes: ["**/*.gen.ts", "packages/db/migrations/**", "apps/web/src/components/ui/**"],
  layerDecisionModel: layerPiDecisionModel({
    provider: "openrouter",
    model: "~typesafe/jev-latest",
  }).pipe(Layer.provide(PiModelRuntime.layer)),
  layerLanguageModel: layerPiLanguageModel({
    provider: "openai-codex",
    model: "gpt-6.2-sol",
    thinkingLevel: "medium",
  }).pipe(Layer.provide(PiModelRuntime.layer)),
} satisfies TraitsConfig;
