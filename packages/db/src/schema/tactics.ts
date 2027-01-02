import type { Drawings } from "@cs-grenade/contracts/drawing";
import type { Side } from "@cs-grenade/contracts/sides";

import { check, index, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { sides } from "@cs-grenade/contracts/sides";

import { user } from "./auth.ts";
import { timestamps, version } from "./columns.ts";
import { grenadeLineup } from "./grenade-lineups.ts";
import { map } from "./maps.ts";
import { oneOf } from "./one-of.ts";

export const tactic = pgTable(
  "tactic",
  {
    id: text("id").primaryKey(),
    mapId: text("map_id")
      .notNull()
      .references(() => map.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    side: text("side").$type<Side>().notNull(),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    description: text("description"),
    drawings: jsonb("drawings").$type<Drawings>().notNull(),
    version,
    ...timestamps,
  },
  (table) => [
    index("tactic_mapId_idx").on(table.mapId),
    index("tactic_createdById_idx").on(table.createdById),
    check("tactic_side", oneOf(table.side, sides)),
  ],
);

export const tacticGrenadeLineup = pgTable(
  "tactic_grenade_lineup",
  {
    tacticId: text("tactic_id")
      .notNull()
      .references(() => tactic.id, { onDelete: "cascade" }),
    grenadeLineupId: text("grenade_lineup_id")
      .notNull()
      .references(() => grenadeLineup.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.tacticId, table.grenadeLineupId] }),
    index("tactic_grenade_lineup_grenadeLineupId_idx").on(table.grenadeLineupId),
  ],
);
