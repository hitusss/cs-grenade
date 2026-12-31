import type { RejectionMessages } from "../rejection-message.ts";

export const grenadeLineupRejectionMessages = {
  MissingLandingSpot: () =>
    "That Landing Spot no longer exists. Refresh the list and choose an existing Landing Spot.",
  DuplicateLandingSpot: () =>
    "A Landing Spot with this ID already exists. Check the Radar for the existing Landing Spot.",
  MissingRadar: () => "That Radar no longer exists. Refresh the list and choose an existing Radar.",
  MissingThrowRadar: () =>
    "The Throw Position's Radar no longer exists. Refresh the list and choose an existing Radar.",
  ThrowOnAnotherMap: () =>
    "The Throw Position and Landing Spot are on different Maps. Choose a Throw Position on the same Map as the Landing Spot.",
  GrenadeLineupOnAnotherMap: () =>
    "The Grenade Lineup cannot be moved because it belongs to another Map. Open it on its own Map and try again.",
  CannotCreateGrenadeLineup: () =>
    "You can't add Grenade Lineups. Ask the Owner to review your Permissions.",
  DuplicateGrenadeLineup: () =>
    "A Grenade Lineup with this ID already exists. Check the Landing Spot for the saved Grenade Lineup before trying again.",
  MissingGrenadeLineup: () =>
    "That Grenade Lineup no longer exists. Refresh the list and choose an existing Grenade Lineup.",
  StaleGrenadeLineup: () =>
    "This Grenade Lineup changed after you started editing it. Copy anything you want to keep, then cancel and edit the latest version.",
  CannotEditGrenadeLineup: () =>
    "You can't edit this Grenade Lineup. Ask the Owner to review your Permissions.",
  CannotDeleteGrenadeLineup: () =>
    "You can't delete this Grenade Lineup. Ask the Owner to review your Permissions.",
} satisfies Partial<RejectionMessages>;
