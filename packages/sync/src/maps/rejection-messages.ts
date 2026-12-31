import type { RejectionMessages } from "../rejection-message.ts";

import { RadarUse } from "./rejections.ts";

export const mapRejectionMessages = {
  MissingMap: () => "That Map no longer exists. Refresh the list and choose an existing Map.",
  MapNameTaken: ({ name }) =>
    `A Map named ${name} already exists. Choose another name and try again.`,
  DuplicateRadarIds: () =>
    "The Map cannot be saved because two Radars share an ID. Add the duplicate Radar as a new Radar and try again.",
  DuplicateRadarNames: () =>
    "The Map cannot be saved because two Radars share a name. Rename one of them and try again.",
  RadarOnAnotherMap: () =>
    "The Radar cannot be saved because its ID belongs to another Map. Add it as a new Radar and try again.",
  RadarInUse: ({ name, use }) =>
    use === undefined
      ? `The Radar ${name} cannot be removed because other content uses it. Keep this Radar on the Map and try again.`
      : RadarUse.match(use, {
          LandingSpot: () =>
            `The Radar ${name} cannot be removed because it has a Landing Spot. Keep this Radar on the Map and try again.`,
          ThrowPosition: () =>
            `The Radar ${name} cannot be removed because it has a Throw Position. Keep this Radar on the Map and try again.`,
          Drawing: () =>
            `The Radar ${name} cannot be removed because a Tactic has drawings on it. Keep this Radar on the Map and try again.`,
        }),
  CannotCreateMap: () => "You can't add Maps. Ask the Owner to review your Permissions.",
  DuplicateMap: () =>
    "A Map with this ID already exists. Check Maps for the saved Map before trying again.",
  CannotEditMap: () => "You can't edit this Map. Ask the Owner to review your Permissions.",
  StaleMap: () =>
    "This Map changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
  CannotDeleteMap: () => "You can't delete this Map. Ask the Owner to review your Permissions.",
  ServerTransactionRequired: () =>
    "The Map could not be deleted because the request was not processed by the server. Reconnect and try again.",
  MapHasProtectedContent: ({ name }) =>
    `You can't delete the Map ${name} because it contains content you can't delete. Ask the Owner to review your Permissions.`,
  MapHasProtectedGrenadeLineups: ({ name }) =>
    `You can't delete the Map ${name} because it contains Grenade Lineups you can't delete. Ask the Owner to review your Permissions.`,
  MapHasProtectedTactics: ({ name }) =>
    `You can't delete the Map ${name} because it contains Tactics you can't delete. Ask the Owner to review your Permissions.`,
} satisfies Partial<RejectionMessages>;
