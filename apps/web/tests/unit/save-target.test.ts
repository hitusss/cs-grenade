import { Option } from "effect";
import { expect, test } from "vite-plus/test";

import { newTarget, nextSaveOf, saveConflictOf, SaveTarget } from "@/features/tactics/save-target";

const edited = SaveTarget.cases.Existing.make({ tacticId: "round", expectedVersion: 3 });

const currentTactic = (version: number) =>
  Option.some({
    id: "round",
    name: "First round",
    mapId: "mirage",
    side: "t" as const,
    description: "",
    drawings: [],
    grenadeLineupIds: [],
    createdById: null,
    version,
  });

const unchanged = { current: currentTactic(3), deleted: false, canSaveAsNew: true };

const ready = {
  map: Option.some({ id: "mirage" }),
  saving: false,
  hasConflict: false,
  savesAsNew: false,
  hasDeletedContent: false,
};

test("a new Tactic and an unchanged Tactic have no conflict", () => {
  expect(saveConflictOf(newTarget, unchanged)).toEqual(Option.none());
  expect(saveConflictOf(edited, unchanged)).toEqual(Option.none());
});

test("a Tactic changed by someone else conflicts with the edit", () => {
  expect(saveConflictOf(edited, { ...unchanged, current: currentTactic(4) })).toEqual(
    Option.some(
      "This Tactic changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
    ),
  );
});

test("a deleted Tactic offers saving as new only when the Member can", () => {
  const deleted = { ...unchanged, current: Option.none(), deleted: true };

  expect(saveConflictOf(edited, deleted)).toEqual(
    Option.some(
      "This Tactic was deleted after you started editing it. Save your draft as a new Tactic to keep it.",
    ),
  );
  expect(saveConflictOf(edited, { ...deleted, canSaveAsNew: false })).toEqual(
    Option.some(
      "This Tactic was deleted after you started editing it. Copy anything you want to keep, then cancel.",
    ),
  );
});

test("a Tactic that is still loading has no conflict yet", () => {
  expect(saveConflictOf(edited, { ...unchanged, current: Option.none() })).toEqual(Option.none());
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
