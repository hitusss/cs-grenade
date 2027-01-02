import { integer, timestamp } from "drizzle-orm/pg-core";
import { Context, DateTime, Effect, Fiber } from "effect";

import { initialVersion } from "@cs-grenade/contracts/version";

const updatedAt = () => {
  const context = Fiber.getCurrent()?.context ?? Context.empty();

  return Effect.runSyncWith(context)(DateTime.nowAsDate);
};

export const version = integer("version").notNull().default(initialVersion);

export const timestamps = {
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(updatedAt).notNull(),
};
