import { Schema } from "effect";

import { submitIdle, SubmitStatus } from "@/lib/submit-status";
import { newTarget, SaveTarget } from "./save-target";
import { emptyTacticFields, TacticFields } from "./tactic-form";

export const TacticEditing = Schema.TaggedUnion({
  Viewing: {},
  Editing: {
    target: SaveTarget,
    initial: Schema.toType(TacticFields),
    saveStatus: SubmitStatus,
  },
});
export type TacticEditing = typeof TacticEditing.Type;
export type EditingTactic = typeof TacticEditing.cases.Editing.Type;

export const viewing = TacticEditing.cases.Viewing.make({});

export const editing = (target: SaveTarget, { initial }: { readonly initial: TacticFields }) =>
  TacticEditing.cases.Editing.make({ target, initial, saveStatus: submitIdle });

export const creating = editing(newTarget, { initial: emptyTacticFields });
