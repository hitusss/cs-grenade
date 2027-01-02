import type { MouseButton, Movement } from "@cs-grenade/contracts/grenade-lineups";
import type { Grenade } from "@cs-grenade/contracts/grenades";
import type { MediaId } from "@cs-grenade/contracts/media";
import type { Side } from "@cs-grenade/contracts/sides";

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

import { mouseButtons, movements } from "@cs-grenade/contracts/grenade-lineups";
import { grenades } from "@cs-grenade/contracts/grenades";
import { sides } from "@cs-grenade/contracts/sides";

import { user } from "./auth.ts";
import { timestamps, version } from "./columns.ts";
import { radar } from "./maps.ts";
import { media } from "./media.ts";
import { oneOf } from "./one-of.ts";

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

export const grenadeLineup = pgTable(
  "grenade_lineup",
  {
    id: text("id").primaryKey(),
    landingSpotId: text("landing_spot_id")
      .notNull()
      .references(() => landingSpot.id),
    name: text("name").notNull(),
    grenade: text("grenade").$type<Grenade>().notNull(),
    side: text("side").$type<Side>().notNull(),
    throwRadarId: text("throw_radar_id")
      .notNull()
      .references(() => radar.id),
    throwX: doublePrecision("throw_x").notNull(),
    throwY: doublePrecision("throw_y").notNull(),
    mouseButton: text("mouse_button").$type<MouseButton>().notNull(),
    jumpThrow: boolean("jump_throw").notNull(),
    movement: text("movement").$type<Movement>().notNull(),
    otherMovement: text("other_movement"),
    airTime: doublePrecision("air_time"),
    description: text("description"),
    videoMediaId: text("video_media_id")
      .$type<MediaId>()
      .references(() => media.id),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    version,
    ...timestamps,
  },
  (table) => [
    index("grenade_lineup_landingSpotId_idx").on(table.landingSpotId),
    index("grenade_lineup_throwRadarId_idx").on(table.throwRadarId),
    index("grenade_lineup_createdById_idx").on(table.createdById),
    index("grenade_lineup_videoMediaId_idx")
      .on(table.videoMediaId)
      .where(sql`${table.videoMediaId} is not null`),
    check("grenade_lineup_grenade", oneOf(table.grenade, grenades)),
    check("grenade_lineup_side", oneOf(table.side, sides)),
    check("grenade_lineup_mouse_button", oneOf(table.mouseButton, mouseButtons)),
    check("grenade_lineup_movement", oneOf(table.movement, movements)),
    check(
      "grenade_lineup_other_movement",
      sql`(${table.movement} = 'other') = (${table.otherMovement} is not null)`,
    ),
    check("grenade_lineup_throw_x_on_radar", sql`${table.throwX} between 0 and 1`),
    check("grenade_lineup_throw_y_on_radar", sql`${table.throwY} between 0 and 1`),
  ],
);

export const grenadeLineupImage = pgTable(
  "grenade_lineup_image",
  {
    mediaId: text("media_id")
      .$type<MediaId>()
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
