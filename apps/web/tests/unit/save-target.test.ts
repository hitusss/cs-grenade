import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { newTarget, nextSaveOf, saveConflictOf, SaveTarget } from "@/features/tactics/save-target";

const edited = SaveTarget.cases.Existing.make({ tacticId: "round", expectedVersion: 3 });

const ready = {
  map: Option.some({ id: "mirage" }),
  saving: false,
  hasConflict: false,
  savesAsNew: false,
  hasDeletedContent: false,
};

test("a Tactic that is still loading has no conflict yet", () => {
  expect(
    saveConflictOf(edited, { current: Option.none(), deleted: false, canSaveAsNew: true }),
  ).toEqual(Option.none());
});

test("the next save goes to the edited Tactic, or to a new one when saving as new", () => {
  expect(nextSaveOf(edited, ready)).toEqual(Option.some({ mapId: "mirage", target: edited }));
  expect(nextSaveOf(edited, { ...ready, hasConflict: true, savesAsNew: true })).toEqual(
    Option.some({ mapId: "mirage", target: newTarget }),
  );
});

test.each([
  ["no Map is chosen", { map: Option.none() }],
  ["another save is running", { saving: true }],
  ["the Tactic has a conflict", { hasConflict: true }],
  ["the Tactic uses deleted content", { hasDeletedContent: true }],
])("a Tactic can't be saved while %s", (_reason, change) => {
  expect(nextSaveOf(edited, { ...ready, ...change })).toEqual(Option.none());
});
