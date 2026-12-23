import type { RejectionMessages } from "../rejection-message.ts";

import { TacticLineupConflict } from "./rejections.ts";

export const tacticRejectionMessages = {
  DrawingOutsideMap: () =>
    "The Tactic cannot be saved because a drawing uses a Radar outside this Map. Redraw it on this Map and try again.",
  InvalidTacticLineups: ({ conflict }) =>
    conflict === undefined
      ? "The Tactic contains repeated or unavailable Grenade Lineups. Choose distinct Grenade Lineups from this Map and try again."
      : TacticLineupConflict.match(conflict, {
          Repeated: () =>
            "The Tactic links to the same Grenade Lineup more than once. Remove the duplicate link and try again.",
          UnavailableOnMap: () =>
            "The Tactic links to a Grenade Lineup that is unavailable on this Map. Remove that link and try again.",
        }),
  CannotCreateTactic: () =>
    "Your Roles do not grant Permission to add Tactics. Check your Roles with the Owner before trying again.",
  DuplicateTactic: () =>
    "A Tactic with this ID already exists. Check Tactics for the saved Tactic before trying again.",
  CannotEditTactic: () =>
    "Your Roles do not grant Permission to edit Tactics. Check your Roles with the Owner before trying again.",
  MissingTactic: () =>
    "That Tactic no longer exists on this Map. Refresh the list and choose an existing Tactic.",
  StaleTactic: () =>
    "This Tactic changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
  CannotDeleteTactic: () =>
    "Your Roles do not grant Permission to delete Tactics. Check your Roles with the Owner before trying again.",
} satisfies Partial<RejectionMessages>;
