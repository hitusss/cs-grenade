import { Schema } from "effect";

import { newTarget, SaveTarget } from "./save-target";
import { emptyTacticFields, TacticFields } from "./tactic-form";

export const TacticEditing = Schema.TaggedUnion({
  Viewing: {},
  Editing: {
    target: SaveTarget,
    initial: Schema.toType(TacticFields),
  },
});
export type TacticEditing = typeof TacticEditing.Type;

export const viewing = TacticEditing.cases.Viewing.make({});

export const editing = (target: SaveTarget, { initial }: { readonly initial: TacticFields }) =>
  TacticEditing.cases.Editing.make({ target, initial });

export const creating = editing(newTarget, { initial: emptyTacticFields });
