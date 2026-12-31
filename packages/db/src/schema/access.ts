import type { Permission } from "@cs-grenade/contracts/access";

import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { instanceId } from "@cs-grenade/contracts/access";

import { user } from "./auth.ts";
import { timestamps } from "./columns.ts";

export const instance = pgTable(
  "instance",
  {
    id: text("id").primaryKey().default(instanceId),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [check("instance_singleton", sql`${table.id} = ${sql.raw(`'${instanceId}'`)}`)],
);

export const role = pgTable(
  "role",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    color: text("color"),
    rank: integer("rank").notNull(),
    ...timestamps,
  },
  (table) => [check("role_color_hex", sql`${table.color} ~ '^#[0-9a-f]{6}$'`)],
);

export const rolePermission = pgTable(
  "role_permission",
  {
    roleId: text("role_id")
      .notNull()
      .references(() => role.id, { onDelete: "cascade" }),
    permission: text("permission").$type<Permission>().notNull(),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permission] })],
);

export const memberRole = pgTable(
  "member_role",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => role.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.roleId] }),
    index("member_role_roleId_idx").on(table.roleId),
  ],
);

export const invite = pgTable(
  "invite",
  {
    id: text("id").primaryKey(),
    createdById: text("created_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    secretHash: text("secret_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [index("invite_createdById_idx").on(table.createdById)],
);

export const inviteRole = pgTable(
  "invite_role",
  {
    inviteId: text("invite_id")
      .notNull()
      .references(() => invite.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => role.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [
    primaryKey({ columns: [table.inviteId, table.roleId] }),
    index("invite_role_roleId_idx").on(table.roleId),
  ],
);
