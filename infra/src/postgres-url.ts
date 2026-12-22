import type { PostgresOrigin } from "@alchemy.run/neon";

import { Redacted } from "effect";

export const postgresUrl = (
  origin: PostgresOrigin,
  queryParameters: globalThis.Record<string, string> = {},
) => {
  const url = new URL(`postgres://${origin.host}:${origin.port}/${origin.database}`);
  url.username = origin.user;
  url.password = Redacted.value(origin.password);

  for (const [key, value] of Object.entries(queryParameters)) {
    url.searchParams.set(key, value);
  }

  return Redacted.make(url.toString());
};
