import type { MediaId } from "@cs-grenade/contracts/media";

import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

import { timestamps, version } from "./columns.ts";
import { media } from "./media.ts";

export const map = pgTable(
  "map",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    logoMediaId: text("logo_media_id")
      .$type<MediaId>()
      .notNull()
      .references(() => media.id),
    version,
    ...timestamps,
  },
  (table) => [uniqueIndex("map_name_unique").on(sql`lower(${table.name})`)],
);

export const radar = pgTable(
  "radar",
  {
    id: text("id").primaryKey(),
    mapId: text("map_id")
      .notNull()
      .references(() => map.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    imageMediaId: text("image_media_id")
      .$type<MediaId>()
      .notNull()
      .references(() => media.id),
    sortOrder: integer("sort_order").notNull(),
    ...timestamps,
  },
  (table) => [index("radar_mapId_idx").on(table.mapId)],
);
