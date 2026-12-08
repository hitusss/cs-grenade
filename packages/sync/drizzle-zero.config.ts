import { drizzleZeroConfig } from "drizzle-zero";

import { relations } from "@cs-grenade/db/relations";
import * as tables from "@cs-grenade/db/schema";

export default drizzleZeroConfig(
  { ...tables, relations },
  {
    tables: {
      user: {
        id: true,
        name: true,
        image: true,
      },
    },
  },
);
