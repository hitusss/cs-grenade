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
      ? `The Radar ${name} cannot be removed because Grenade Lineups use it. Keep this Radar on the Map and try again.`
      : RadarUse.match(use, {
          LandingSpot: () =>
            `The Radar ${name} cannot be removed because it has a Landing Spot. Keep this Radar on the Map and try again.`,
          ThrowPosition: () =>
            `The Radar ${name} cannot be removed because it has a Throw Position. Keep this Radar on the Map and try again.`,
        }),
  CannotCreateMap: () =>
    "Your Roles do not grant Permission to create Maps. Check your Roles with the Owner before trying again.",
  DuplicateMap: () =>
    "A Map with this ID already exists. Check Maps for the saved Map before trying again.",
  CannotEditMap: () =>
    "Your Roles do not grant Permission to edit Maps. Check your Roles with the Owner before trying again.",
  StaleMap: () =>
    "This Map changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
  CannotDeleteMap: () =>
    "Your Roles do not grant Permission to delete Maps. Check your Roles with the Owner before trying again.",
  ServerTransactionRequired: () =>
    "The Map could not be deleted because the request was not processed by the server. Reconnect and try again.",
  MapHasProtectedLineups: ({ name }) =>
    `The Map ${name} cannot be deleted because it contains Grenade Lineups you lack Permission to delete. Check your Roles with the Owner before trying again.`,
  MapHasProtectedTactics: ({ name }) =>
    `The Map ${name} cannot be deleted because it contains Tactics you lack Permission to delete. Check your Roles with the Owner before trying again.`,
} satisfies Partial<RejectionMessages>;
