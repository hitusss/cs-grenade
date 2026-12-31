import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { sql } from "drizzle-orm";
import { Array, pipe } from "effect";

export const oneOf = (column: AnyPgColumn, values: ReadonlyArray<string>) => {
  const list = pipe(
    values,
    Array.map((value) => `'${value}'`),
    Array.join(", "),
  );

  return sql`${column} in (${sql.raw(list)})`;
};
