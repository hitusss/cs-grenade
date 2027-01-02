import type { MediaId, MediaKind } from "@cs-grenade/contracts/media";

import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { mediaKinds } from "@cs-grenade/contracts/media";

import { user } from "./auth.ts";
import { oneOf } from "./one-of.ts";

export const mediaDeletion = pgTable("media_deletion", {
  id: text("id").$type<MediaId>().primaryKey(),
});

export const media = pgTable(
  "media",
  {
    id: text("id").primaryKey(),
    kind: text("kind").$type<MediaKind>().notNull(),
    uploadedById: text("uploaded_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    attachedAt: timestamp("attached_at"),
  },
  (table) => [
    index("media_unattached_idx")
      .on(table.createdAt)
      .where(sql`${table.attachedAt} is null`),
    check("media_kind", oneOf(table.kind, mediaKinds)),
  ],
);
