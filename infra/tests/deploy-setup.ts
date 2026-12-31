import type { ResourceState } from "alchemy/State";

import * as Interaction from "alchemy/Interaction";
import { ConfigProvider, Layer } from "effect";

export type SavedRows = globalThis.Record<
  string,
  globalThis.Record<string, globalThis.Record<string, ResourceState>>
>;

export const terminal = Interaction.makeNonInteractive();

export interface DeploySetup {
  readonly rows?: SavedRows;
  readonly configured?: string;
  readonly interaction?: Interaction.Interaction["Service"];
}

export const deployInputs = (
  { configured = "", interaction = terminal }: DeploySetup,
  { setting }: { readonly setting: string },
) =>
  Layer.merge(
    Layer.succeed(Interaction.Interaction, interaction),
    ConfigProvider.layer(ConfigProvider.fromUnknown({ [setting]: configured })),
  );
