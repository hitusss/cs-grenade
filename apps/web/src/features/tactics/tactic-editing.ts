import { Schema } from "effect";

import { submitIdle, SubmitStatus } from "@/lib/submit-status";
import { newTarget, SaveTarget } from "./save-target";

export const TacticEditing = Schema.TaggedUnion({
  Viewing: {},
  Editing: {
    target: SaveTarget,
    saveStatus: SubmitStatus,
  },
});
export type TacticEditing = typeof TacticEditing.Type;
export type EditingTactic = typeof TacticEditing.cases.Editing.Type;

export const viewing = TacticEditing.cases.Viewing.make({});

export const editing = (target: SaveTarget) =>
  TacticEditing.cases.Editing.make({ target, saveStatus: submitIdle });

export const creating = editing(newTarget);
