import { Array, Schema } from "effect";

import { Drawings } from "@cs-grenade/contracts/drawing";
import { Side } from "@cs-grenade/contracts/sides";
import {
  maxTacticDescriptionLength,
  maxTacticNameLength,
  TacticDescription,
  TacticName,
} from "@cs-grenade/contracts/tactics";
import { versionOf, type Tactic } from "@cs-grenade/sync";

import { formatNumber } from "@/lib/format-number";
import { checkName, checkText } from "@/lib/text-check";
import {
  type AvailableTacticContentIds,
  availableTacticContentOf,
} from "./available-tactic-content";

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

export const tacticDraftOf = (
  { name, mapId, side, description, drawings, grenadeLineupIds }: CurrentTactic,
  available: AvailableTacticContentIds,
): TacticDraft => ({
  name,
  mapId,
  side,
  description,
  ...availableTacticContentOf({ drawings, grenadeLineupIds }, available),
});

const fields = TacticDraft.fields;

export const ValidTacticDraft = Schema.Struct({
  ...fields,
  name: fields.name.check(
    Schema.makeFilter(checkName("Tactic", { schema: TacticName, maxLength: maxTacticNameLength })),
  ),
  description: fields.description.check(
    Schema.makeFilter(
      checkText(TacticDescription, {
        invalid: `The description is too long. Shorten it to ${formatNumber(maxTacticDescriptionLength)} characters or fewer.`,
      }),
    ),
  ),
});

export interface SavedTactic extends TacticDraft {
  readonly id: string;
}

export interface CurrentTactic extends SavedTactic {
  readonly createdById: string | null;
  readonly version: number;
}

export const currentTacticOf = (
  tactic: Tactic & { readonly links: ReadonlyArray<{ readonly grenadeLineupId: string }> },
): CurrentTactic => ({
  id: tactic.id,
  name: tactic.name,
  mapId: tactic.mapId,
  side: tactic.side,
  description: tactic.description ?? "",
  createdById: tactic.createdById,
  drawings: tactic.drawings,
  version: versionOf(tactic),
  grenadeLineupIds: Array.map(tactic.links, ({ grenadeLineupId }) => grenadeLineupId),
});
