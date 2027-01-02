import type { RejectionMessages } from "../rejection-message.ts";

import { TacticGrenadeLineupConflict } from "./rejections.ts";

export const tacticRejectionMessages = {
  DrawingOutsideMap: () =>
    "The Tactic can't be saved because a Drawing uses a Radar outside this Map. Redraw it on this Map and try again.",
  InvalidTacticGrenadeLineups: ({ conflict }) =>
    TacticGrenadeLineupConflict.match(conflict, {
      Repeated: () =>
        "The Tactic links to the same Grenade Lineup more than once. Remove the duplicate link and try again.",
      UnavailableOnMap: () =>
        "The Tactic links to a Grenade Lineup that is unavailable on this Map. Remove that link and try again.",
    }),
  CannotCreateTactic: () => "You can't add Tactics. Ask the Owner to review your Permissions.",
  DuplicateTactic: () =>
    "A Tactic with this ID already exists. Check Tactics for the saved Tactic before trying again.",
  CannotEditTactic: () => "You can't edit this Tactic. Ask the Owner to review your Permissions.",
  MissingTactic: () =>
    "That Tactic no longer exists on this Map. Refresh the list and choose an existing Tactic.",
  StaleTactic: () =>
    "This Tactic changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
  CannotDeleteTactic: () =>
    "You can't delete this Tactic. Ask the Owner to review your Permissions.",
} satisfies Partial<RejectionMessages>;
