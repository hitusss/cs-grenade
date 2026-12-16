import type { Permission } from "@cs-grenade/contracts/access";
import type { MediaKind } from "@cs-grenade/contracts/media";
import type { ReadonlyJSONValue } from "@rocicorp/zero";

import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { zeroDrizzle } from "@rocicorp/zero/server/adapters/drizzle";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Effect } from "effect";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";
import { relations } from "@cs-grenade/db/relations";

import { loadAccess } from "../src/access/load.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { runMutationWithFreshAccess } from "../src/run-mutation.ts";
import { zql as builder, schema } from "../src/schema.ts";

const client = new PGlite();
const database = drizzle({ client, relations });
const zql = zeroDrizzle(schema, database);

interface Request {
  readonly mutator: { readonly mutatorName: string };
  readonly args: ReadonlyJSONValue | undefined;
}

let toUpload: Array<{ readonly id: string; readonly kind: MediaKind }> = [];

const upload = (kind: MediaKind) => {
  const id = crypto.randomUUID();
  toUpload.push({ id, kind });
  return id;
};

const uploadAs = async (userID: string) => {
  for (const { id, kind } of toUpload) {
    await client.query(`insert into media (id, kind, uploaded_by_id) values ($1, $2, $3)`, [
      id,
      kind,
      userID,
    ]);
  }
  toUpload = [];
};

const mutateAs = async (userID: string, request: Request) => {
  await uploadAs(userID);
  return zql.transaction((tx) =>
    Effect.runPromise(
      runMutationWithFreshAccess(
        tx,
        UserId.make(userID),
        request.mutator.mutatorName,
        request.args,
      ),
    ),
  );
};

const rejectionOf = (userID: string, request: Request) =>
  mutateAs(userID, request).then(
    () => undefined,
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );

const radar = (id: string, name: string, imageMediaId = upload("radar")) => ({
  id,
  name,
  imageMediaId,
});

const mapWith = (
  id: string,
  name: string,
  radars = [radar(`${id}-main`, "Main")],
  logoMediaId = upload("mapLogo"),
) => mutators.maps.create({ id, name, logoMediaId, radars });

const attached = async (mediaId: string) =>
  (
    await client.query<{ attached_at: Date | null }>(
      `select attached_at from media where id = $1`,
      [mediaId],
    )
  ).rows[0]?.attached_at != null;

const mapById = (id: string) =>
  zql.run(queries.maps.byId.fn({ args: { id }, ctx: { location: "client", userID: "owner" } }));

const radarNames = async (id: string) =>
  (await mapById(id))?.radars.map((radar) => `${radar.id}:${radar.name}`);

beforeAll(async () => {
  await migrate(database, {
    migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)),
  });
  await client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('mapper', 'Mapper', 'mapper@test'),
      ('player', 'Player', 'player@test'), ('viewer', 'Viewer', 'viewer@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `);
  const permissions: Array<Permission> = ["map.create", "map.update"];
  await mutateAs("owner", mutators.roles.create({ id: "mappers", name: "Mappers" }));
  await mutateAs("owner", mutators.roles.update({ id: "mappers", permissions }));
  await mutateAs("owner", mutators.members.addRole({ userId: "mapper", roleId: "mappers" }));
  await mutateAs("owner", mutators.roles.create({ id: "viewers", name: "Viewers" }));
  await mutateAs("owner", mutators.roles.update({ id: "viewers", permissions: ["map.read"] }));
  await mutateAs("owner", mutators.members.addRole({ userId: "viewer", roleId: "viewers" }));
});

afterAll(() => client.close());

describe("Maps", () => {
  test("only Members with the Map Permissions create, edit and delete them", async () => {
    expect(await rejectionOf("player", mapWith("mirage", "Mirage"))).toBe("You can't create Maps.");
    expect(await rejectionOf("mapper", mapWith("mirage", "Mirage"))).toBeUndefined();
    expect(await rejectionOf("player", mutators.maps.update({ id: "mirage", name: "X" }))).toBe(
      "You can't edit Maps.",
    );
    expect(await rejectionOf("mapper", mutators.maps.delete({ id: "mirage" }))).toBe(
      "You can't delete Maps.",
    );
    expect((await mapById("mirage"))?.name).toBe("Mirage");
  });

  test("two Maps can't share a name, whatever its case", async () => {
    expect(await rejectionOf("owner", mapWith("mirage-2", "MIRAGE"))).toBe(
      "A Map named MIRAGE already exists.",
    );
    await mutateAs("owner", mapWith("inferno", "Inferno"));
    expect(
      await rejectionOf("owner", mutators.maps.update({ id: "inferno", name: "mirage" })),
    ).toBe("A Map named mirage already exists.");
    expect(
      await rejectionOf("owner", mutators.maps.update({ id: "inferno", name: "INFERNO" })),
    ).toBeUndefined();
  });

  test("a Map needs at least one Radar, each with its own name", async () => {
    expect(await rejectionOf("owner", mapWith("empty", "Empty", []))).toBeDefined();
    expect(
      await rejectionOf(
        "owner",
        mapWith("twins", "Twins", [radar("twins-a", "Upper"), radar("twins-b", "upper")]),
      ),
    ).toBe("Each Radar of a Map needs a different name.");
    expect(await mapById("empty")).toBeUndefined();
    expect(await mapById("twins")).toBeUndefined();
  });

  test("saving Radars keeps, renames, reorders, adds and deletes them as listed", async () => {
    await mutateAs(
      "owner",
      mapWith("nuke", "Nuke", [radar("nuke-upper", "Upper"), radar("nuke-lower", "Lower")]),
    );
    expect(await radarNames("nuke")).toEqual(["nuke-upper:Upper", "nuke-lower:Lower"]);

    await mutateAs(
      "mapper",
      mutators.maps.update({
        id: "nuke",
        radars: [radar("nuke-lower", "Lower floor"), radar("nuke-roof", "Roof")],
      }),
    );
    expect(await radarNames("nuke")).toEqual(["nuke-lower:Lower floor", "nuke-roof:Roof"]);
  });

  test("a Radar of another Map can't be taken over", async () => {
    expect(
      await rejectionOf(
        "owner",
        mutators.maps.update({ id: "inferno", radars: [radar("nuke-roof", "Stolen")] }),
      ),
    ).toBe("A Radar with this id already belongs to another Map.");
    expect(await radarNames("nuke")).toContain("nuke-roof:Roof");
  });

  test("a Map's id can't be reused, which would mix in another Map's Radars", async () => {
    expect(await rejectionOf("owner", mapWith("nuke", "Nuke 2"))).toBe(
      "A Map with this id already exists.",
    );
  });

  test("deleting a Map deletes its Radars", async () => {
    await mutateAs("owner", mutators.maps.delete({ id: "nuke" }));
    expect(await mapById("nuke")).toBeUndefined();
    expect(await zql.run(builder.radar.where("mapId", "nuke"))).toEqual([]);
  });

  test("refuses a Media id that isn't one the server gives out", async () => {
    const bad = mutators.maps.create({
      id: "bad",
      name: "Bad",
      logoMediaId: "../../etc/passwd",
      radars: [radar("bad-main", "Main")],
    });
    expect(await rejectionOf("owner", bad)).toBeDefined();
  });
});

describe("viewing Maps", () => {
  const serverQueryAs = async (id: string) => {
    const userID = UserId.make(id);
    const ctx = {
      location: "server",
      userID,
      access: await Effect.runPromise(loadAccess(zql, userID)),
    } as const;
    return {
      list: await zql.run(queries.maps.list.fn({ args: undefined, ctx })),
      one: await zql.run(queries.maps.byId.fn({ args: { id: "mirage" }, ctx })),
    };
  };

  test("needs View Maps, which creating, editing or deleting Maps implies", async () => {
    const player = await serverQueryAs("player");
    expect(player.list).toEqual([]);
    expect(player.one).toBeUndefined();

    for (const userID of ["viewer", "mapper", "owner"]) {
      const member = await serverQueryAs(userID);
      expect(member.list.map((map) => map.name)).toContain("Mirage");
      expect(member.one?.radars.length).toBeGreaterThan(0);
    }
  });
});

describe("media of Maps", () => {
  test("saving a Map keeps the logo and Radars it uses, and lets go of replaced ones", async () => {
    const logo = upload("mapLogo");
    const upper = radar("vertigo-upper", "Upper");
    const lower = radar("vertigo-lower", "Lower");
    await mutateAs("mapper", mapWith("vertigo", "Vertigo", [upper, lower], logo));
    for (const id of [logo, upper.imageMediaId, lower.imageMediaId]) {
      expect(await attached(id)).toBe(true);
    }

    const newLogo = upload("mapLogo");
    const newUpper = radar("vertigo-upper", "Upper");
    await mutateAs(
      "mapper",
      mutators.maps.update({ id: "vertigo", logoMediaId: newLogo, radars: [newUpper] }),
    );
    expect(await attached(newLogo)).toBe(true);
    expect(await attached(newUpper.imageMediaId)).toBe(true);
    for (const id of [logo, upper.imageMediaId, lower.imageMediaId]) {
      expect(await attached(id)).toBe(false);
    }

    await mutateAs("owner", mutators.maps.delete({ id: "vertigo" }));
    expect(await attached(newLogo)).toBe(false);
    expect(await attached(newUpper.imageMediaId)).toBe(false);
  });

  test("in the browser, which never receives media rows, saving a Map leaves its uploads to the server", async () => {
    const logo = upload("mapLogo");
    const main = radar("overpass-main", "Main");
    await uploadAs("mapper");
    await zql.transaction((tx) =>
      mutators.maps.create.fn({
        args: { id: "overpass", name: "Overpass", logoMediaId: logo, radars: [main] },
        tx,
        ctx: { location: "client", userID: "mapper" },
      }),
    );
    expect(await radarNames("overpass")).toEqual(["overpass-main:Main"]);
    expect(await attached(logo)).toBe(false);
    expect(await attached(main.imageMediaId)).toBe(false);
  });

  test("optimistic Map deletion removes the local rows without detaching media", async () => {
    const logo = upload("mapLogo");
    const main = radar("train-main", "Main");
    await mutateAs("owner", mapWith("train", "Train", [main], logo));
    await zql.transaction((tx) =>
      mutators.maps.delete.fn({
        args: { id: "train" },
        tx,
        ctx: { location: "client", userID: "owner" },
      }),
    );
    expect(await mapById("train")).toBeUndefined();
    expect(await zql.run(builder.radar.where("mapId", "train"))).toEqual([]);
    expect(await attached(logo)).toBe(true);
    expect(await attached(main.imageMediaId)).toBe(true);
  });

  test("an upload is only used by its uploader, once, where its kind belongs", async () => {
    const refused = "That upload can't be used here. Upload the file again.";

    const othersLogo = upload("mapLogo");
    await uploadAs("owner");
    expect(await rejectionOf("mapper", mapWith("anubis", "Anubis", undefined, othersLogo))).toBe(
      refused,
    );

    const radarAsLogo = upload("radar");
    expect(await rejectionOf("mapper", mapWith("anubis", "Anubis", undefined, radarAsLogo))).toBe(
      refused,
    );

    expect(
      await rejectionOf("mapper", mapWith("anubis", "Anubis", undefined, crypto.randomUUID())),
    ).toBe(refused);

    const logo = upload("mapLogo");
    await mutateAs("mapper", mapWith("anubis", "Anubis", undefined, logo));
    expect(await rejectionOf("mapper", mapWith("ancient", "Ancient", undefined, logo))).toBe(
      refused,
    );
    expect(await mapById("ancient")).toBeUndefined();
  });
});
