import type { EncodedTacticDraft } from "@cs-grenade/contracts/tactics";
import type { Tactic } from "@cs-grenade/sync";
import type { AvailableTacticContentIds } from "./available-tactic-content";

import { Array, Option, Schema } from "effect";

import { Drawings } from "@cs-grenade/contracts/drawing";
import { Side } from "@cs-grenade/contracts/sides";
import {
  maxTacticDescriptionLength,
  maxTacticNameLength,
  TacticDescription,
  TacticName,
} from "@cs-grenade/contracts/tactics";
import { versionOf } from "@cs-grenade/sync";

import { formatNumber } from "@/lib/format-number";
import { checkName, checkText } from "@/lib/text-check";
import { availableTacticContentOf } from "./available-tactic-content";

export const TacticFields = Schema.Struct({
  name: Schema.String,
  mapId: Schema.Option(Schema.String),
  side: Side,
  description: Schema.String,
  drawings: Drawings,
  grenadeLineupIds: Schema.Array(Schema.String),
});
export type TacticFields = typeof TacticFields.Type;

export const emptyTacticFields: TacticFields = {
  name: "",
  mapId: Option.none(),
  side: "any",
  description: "",
  drawings: [],
  grenadeLineupIds: [],
};

export const tacticFieldsOf = (
  { name, mapId, side, description, drawings, grenadeLineupIds }: CurrentTactic,
  available: AvailableTacticContentIds,
): TacticFields => ({
  name,
  mapId,
  side,
  description,
  ...availableTacticContentOf({ drawings, grenadeLineupIds }, available),
});

export const tacticDraftOf = (fields: TacticFields, mapId: string): EncodedTacticDraft => ({
  ...fields,
  mapId,
  name: fields.name.trim(),
  description: fields.description.trim() || null,
});

const fields = TacticFields.fields;

export const ValidTacticFields = Schema.Struct({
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

interface SavedTactic extends TacticFields {
  readonly id: string;
}

export interface CurrentTactic extends SavedTactic {
  readonly createdById: Option.Option<string>;
  readonly version: number;
}

export const currentTacticOf = (
  tactic: Tactic & { readonly links: ReadonlyArray<{ readonly grenadeLineupId: string }> },
): CurrentTactic => ({
  id: tactic.id,
  name: tactic.name,
  mapId: Option.some(tactic.mapId),
  side: tactic.side,
  description: tactic.description ?? "",
  createdById: Option.fromNullishOr(tactic.createdById),
  drawings: tactic.drawings,
  version: versionOf(tactic),
  grenadeLineupIds: Array.map(tactic.links, ({ grenadeLineupId }) => grenadeLineupId),
});
