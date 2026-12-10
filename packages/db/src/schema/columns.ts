import { timestamp } from "drizzle-orm/pg-core";

/**
 * `$onUpdate` only runs for updates made through Drizzle. Writers that use
 * their own SQL, like Zero mutators, set `updatedAt` themselves.
 */
export const timestamps = {
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
};
