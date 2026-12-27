import { Schema } from "effect";

import { Drawings } from "@cs-grenade/contracts/drawing";
import { Side } from "@cs-grenade/contracts/sides";
import { maxTacticDescriptionLength } from "@cs-grenade/contracts/tactics";

export const TacticDraft = Schema.Struct({
  name: Schema.String,
  mapId: Schema.String,
  side: Side,
  description: Schema.String,
  drawings: Drawings,
  grenadeLineupIds: Schema.Array(Schema.String),
});
export type TacticDraft = typeof TacticDraft.Type;

export const emptyTacticDraft: TacticDraft = {
  name: "",
  mapId: "",
  side: "any",
  description: "",
  drawings: [],
  grenadeLineupIds: [],
};

export const DraftTacticName = Schema.String.check(
  Schema.makeFilter(
    (name: string) => name.trim() !== "" || "The Tactic name is missing. Enter a name.",
  ),
);

export const DraftTacticDescription = Schema.String.check(
  Schema.makeFilter(
    (description: string) =>
      description.length <= maxTacticDescriptionLength ||
      `The description is too long. Shorten it to ${maxTacticDescriptionLength.toLocaleString("en")} characters or fewer.`,
  ),
);

export interface SavedTactic extends TacticDraft {
  readonly id: string;
}

export interface CurrentTactic extends SavedTactic {
  readonly version: number;
}
