import type { Grenade, MouseButton, Movement, Side } from "@cs-grenade/contracts/grenade-lineups";

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
} from "drizzle-orm/pg-core";

import { user } from "./auth.ts";
import { timestamps } from "./columns.ts";
import { radar } from "./maps.ts";
import { media } from "./media.ts";

/**
 * Where grenades are meant to end up, shared by every Grenade Lineup that lands there.
 * `x` and `y` are fractions of the Radar's width and height, from its top left corner.
 */
export const landingSpot = pgTable(
  "landing_spot",
  {
    id: text("id").primaryKey(),
    radarId: text("radar_id")
      .notNull()
      .references(() => radar.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    x: doublePrecision("x").notNull(),
    y: doublePrecision("y").notNull(),
    ...timestamps,
  },
  (table) => [
    index("landing_spot_radarId_idx").on(table.radarId),
    check("landing_spot_x_on_radar", sql`${table.x} between 0 and 1`),
    check("landing_spot_y_on_radar", sql`${table.y} between 0 and 1`),
  ],
);

/**
 * A repeatable way to throw a grenade from a Throw Position to a Landing Spot. The
 * Throw Position is its own, on any Radar of the Landing Spot's Map, such as a floor
 * above it.
 */
export const grenadeLineup = pgTable(
  "grenade_lineup",
  {
    id: text("id").primaryKey(),
    landingSpotId: text("landing_spot_id")
      .notNull()
      .references(() => landingSpot.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    grenade: text("grenade").$type<Grenade>().notNull(),
    side: text("side").$type<Side>().notNull(),
    // Not cascaded: the Grenade Lineup would go, and leave its Landing Spot, on another
    // Radar, behind. Deleting the whole Map still cascades to it through the Landing Spot.
    throwRadarId: text("throw_radar_id")
      .notNull()
      .references(() => radar.id),
    throwX: doublePrecision("throw_x").notNull(),
    throwY: doublePrecision("throw_y").notNull(),
    mouseButton: text("mouse_button").$type<MouseButton>().notNull(),
    jumpThrow: boolean("jump_throw").notNull(),
    movement: text("movement").$type<Movement>().notNull(),
    /** The movement in the player's own words, with `other` only. */
    otherMovement: text("other_movement"),
    /** Seconds from the throw until the grenade lands. */
    airTime: doublePrecision("air_time"),
    /** Markdown. */
    description: text("description"),
    videoMediaId: text("video_media_id").references(() => media.id),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (table) => [
    index("grenade_lineup_landingSpotId_idx").on(table.landingSpotId),
    index("grenade_lineup_throwRadarId_idx").on(table.throwRadarId),
    check("grenade_lineup_grenade", sql`${table.grenade} in ('smoke', 'flash', 'molotov', 'he')`),
    check("grenade_lineup_side", sql`${table.side} in ('any', 'ct', 't')`),
    check("grenade_lineup_mouse_button", sql`${table.mouseButton} in ('left', 'right', 'both')`),
    check(
      "grenade_lineup_movement",
      sql`${table.movement} in ('standing', 'crouching', 'walking', 'running', 'other')`,
    ),
    check(
      "grenade_lineup_other_movement",
      sql`(${table.movement} = 'other') = (${table.otherMovement} is not null)`,
    ),
    check("grenade_lineup_throw_x_on_radar", sql`${table.throwX} between 0 and 1`),
    check("grenade_lineup_throw_y_on_radar", sql`${table.throwY} between 0 and 1`),
  ],
);

/** The images of a Grenade Lineup, shown by `sortOrder`. */
export const grenadeLineupImage = pgTable(
  "grenade_lineup_image",
  {
    mediaId: text("media_id")
      .primaryKey()
      .references(() => media.id),
    grenadeLineupId: text("grenade_lineup_id")
      .notNull()
      .references(() => grenadeLineup.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    ...timestamps,
  },
  (table) => [index("grenade_lineup_image_grenadeLineupId_idx").on(table.grenadeLineupId)],
);
