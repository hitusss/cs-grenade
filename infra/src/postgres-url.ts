import type { PostgresOrigin } from "@alchemy.run/neon";

import * as Redacted from "effect/Redacted";

export const postgresUrl = (origin: PostgresOrigin, params: Record<string, string> = {}) => {
  const url = new URL(`postgres://${origin.host}:${origin.port}/${origin.database}`);
  url.username = origin.user;
  url.password = Redacted.value(origin.password);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return Redacted.make(url.toString());
};
