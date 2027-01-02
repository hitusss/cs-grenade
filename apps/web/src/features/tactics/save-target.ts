import type { CurrentTactic } from "./tactic-form";

import { Option, Schema } from "effect";

import { Rejection } from "@cs-grenade/sync";

import { versionConflictOf } from "@/features/sync/version-conflict";

export const SaveTarget = Schema.TaggedUnion({
  New: {},
  Existing: { tacticId: Schema.String, expectedVersion: Schema.Int },
});
export type SaveTarget = typeof SaveTarget.Type;

export const newTarget = SaveTarget.cases.New.make({});

export const saveConflictOf = (
  target: SaveTarget,
  {
    current,
    deleted,
    canSaveAsNew,
  }: {
    readonly current: Option.Option<CurrentTactic>;
    readonly deleted: boolean;
    readonly canSaveAsNew: boolean;
  },
): Option.Option<string> =>
  SaveTarget.match(target, {
    New: () => Option.none(),
    Existing: ({ tacticId, expectedVersion }) =>
      versionConflictOf(expectedVersion, {
        latest: current,
        isComplete: deleted,
        deleted: canSaveAsNew
          ? "This Tactic was deleted after you started editing it. Save your draft as a new Tactic to keep it."
          : "This Tactic was deleted after you started editing it. Copy anything you want to keep, then cancel.",
        stale: Rejection.cases.StaleTactic.make({ tacticId }),
      }),
  });

export interface NextSave {
  readonly mapId: string;
  readonly target: SaveTarget;
}

export const nextSaveOf = (
  target: SaveTarget,
  {
    map,
    saving,
    hasConflict,
    savesAsNew,
    hasDeletedContent,
  }: {
    readonly map: Option.Option<{ readonly id: string }>;
    readonly saving: boolean;
    readonly hasConflict: boolean;
    readonly savesAsNew: boolean;
    readonly hasDeletedContent: boolean;
  },
): Option.Option<NextSave> => {
  const conflictBlocksSaving = hasConflict && !savesAsNew;

  if (saving || conflictBlocksSaving || hasDeletedContent) {
    return Option.none();
  }

  return Option.map(map, ({ id }) => ({ mapId: id, target: savesAsNew ? newTarget : target }));
};
