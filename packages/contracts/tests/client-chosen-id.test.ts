import { Schema } from "effect";
import { expect, test } from "vite-plus/test";

import { RoleId } from "../src/access.ts";
import { GrenadeLineupId, LandingSpotId } from "../src/grenade-lineups.ts";
import { InviteId } from "../src/invites.ts";
import { MapId, RadarId } from "../src/maps.ts";
import { TacticId } from "../src/tactics.ts";

const uuid = "3f2b8a52-6c1d-4e0f-9a7b-5d8c1e2f3a4b";

test.each([
  { name: "Role", schema: RoleId },
  { name: "Invite", schema: InviteId },
  { name: "Map", schema: MapId },
  { name: "Radar", schema: RadarId },
  { name: "Landing Spot", schema: LandingSpotId },
  { name: "Grenade Lineup", schema: GrenadeLineupId },
  { name: "Tactic", schema: TacticId },
])("a $name ID is refused when it is too long for zero-cache to store", ({ schema }) => {
  const isId = Schema.is(schema);

  expect(isId(uuid)).toBe(true);
  expect(isId("a".repeat(65))).toBe(false);
});
