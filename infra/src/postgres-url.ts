import type { PostgresOrigin } from "@alchemy.run/neon";

import { Record, Redacted } from "effect";

export const postgresUrlOf = (
  origin: PostgresOrigin,
  queryParameters: globalThis.Record<string, string> = {},
) => {
  const url = new URL(`postgres://${origin.host}:${origin.port}/${origin.database}`);
  url.username = origin.user;
  url.password = Redacted.value(origin.password);

  for (const [key, value] of Record.toEntries(queryParameters)) {
    url.searchParams.set(key, value);
  }

  return Redacted.make(url.toString());
};
