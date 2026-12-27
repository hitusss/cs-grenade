import type { CurrentTactic } from "./tactic-draft";

import { Option, Schema } from "effect";

import { Rejection, rejectionMessage } from "@cs-grenade/sync";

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
    readonly current: CurrentTactic | undefined;
    readonly deleted: boolean;
    readonly canSaveAsNew: boolean;
  },
): Option.Option<string> =>
  SaveTarget.match(target, {
    New: () => Option.none(),
    Existing: ({ tacticId, expectedVersion }) => {
      if (deleted) {
        return Option.some(
          canSaveAsNew
            ? "This Tactic was deleted after you started editing it. Save your draft as a new Tactic to keep it."
            : "This Tactic was deleted after you started editing it. Copy anything you want to keep, then cancel.",
        );
      }

      return current !== undefined && current.version !== expectedVersion
        ? Option.some(rejectionMessage(Rejection.cases.StaleTactic.make({ tacticId })))
        : Option.none();
    },
  });
