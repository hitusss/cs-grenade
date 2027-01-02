import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { migrationsDir } from "./migrations-dir.ts";

export const pgliteTemplateVariable = "CS_GRENADE_PGLITE_TEMPLATE";

const setup = async () => {
  const client = new PGlite();
  await migrate(drizzle({ client }), { migrationsFolder: migrationsDir });
  const dataDir = await client.dumpDataDir("none");
  await client.close();

  const directory = await mkdtemp(join(tmpdir(), "cs-grenade-pglite-"));
  const template = join(directory, "migrated.tar");
  await writeFile(template, new Uint8Array(await dataDir.arrayBuffer()));
  process.env[pgliteTemplateVariable] = template;

  return () => rm(directory, { recursive: true, force: true });
};

export default setup;
