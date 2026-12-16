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
import { LandingSpotId, type LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";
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

const attached = async (mediaId: string) =>
  (
    await client.query<{ attached_at: Date | null }>(
      `select attached_at from media where id = $1`,
      [mediaId],
    )
  ).rows[0]?.attached_at != null;

const newLandingSpot = (id: string, radarId = "mirage-main"): LandingSpotChoice => ({
  _tag: "New",
  id: LandingSpotId.make(id),
  radarId: RadarId.make(radarId),
  name: `Landing Spot ${id}`,
  x: 0.5,
  y: 0.25,
});

const existingLandingSpot = (id: string): LandingSpotChoice => ({
  _tag: "Existing",
  id: LandingSpotId.make(id),
});

const grenadeLineupArgs = (
  id: string,
  landingSpot: LandingSpotChoice,
  media: { imageMediaIds: Array<string>; videoMediaId: string | null } = {
    imageMediaIds: [upload("grenadeLineupImage")],
    videoMediaId: null,
  },
) => ({
  id,
  landingSpot,
  name: `Grenade Lineup ${id}`,
  grenade: "smoke" as const,
  side: "t" as const,
  throwPosition: {
    radarId: landingSpot._tag === "New" ? landingSpot.radarId : "mirage-main",
    x: 0.1,
    y: 0.9,
  },
  mouseButton: "left" as const,
  jumpThrow: true,
  movement: "standing" as const,
  otherMovement: null,
  airTime: 1.5,
  description: "**Aim** at the antenna.",
  media,
});

const grenadeLineupById = (id: string) =>
  zql.run(
    queries.grenadeLineups.byId.fn({ args: { id }, ctx: { location: "client", userID: "owner" } }),
  );

const landingSpotsOfMirage = () =>
  zql.run(
    queries.grenadeLineups.landingSpotsOfMap.fn({
      args: { mapId: "mirage" },
      ctx: { location: "client", userID: "owner" },
    }),
  );

beforeAll(async () => {
  await migrate(database, {
    migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)),
  });
  await client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('author', 'Author', 'author@test'),
      ('other', 'Other', 'other@test'), ('editor', 'Editor', 'editor@test'),
      ('viewer', 'Viewer', 'viewer@test'), ('player', 'Player', 'player@test'),
      ('mapper', 'Mapper', 'mapper@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `);
  const roles: Array<[string, Array<Permission>, Array<string>]> = [
    ["authors", ["grenadeLineup.create"], ["author", "other"]],
    ["editors", ["grenadeLineup.update", "grenadeLineup.delete"], ["editor"]],
    ["viewers", ["grenadeLineup.read"], ["viewer"]],
    ["mappers", ["map.delete"], ["mapper"]],
  ];
  for (const [id, permissions, members] of roles) {
    await mutateAs("owner", mutators.roles.create({ id, name: id }));
    await mutateAs("owner", mutators.roles.update({ id, permissions }));
    for (const userId of members) {
      await mutateAs("owner", mutators.members.addRole({ userId, roleId: id }));
    }
  }
  await mutateAs(
    "owner",
    mutators.maps.create({
      id: "mirage",
      name: "Mirage",
      logoMediaId: upload("mapLogo"),
      radars: [
        { id: "mirage-main", name: "Main", imageMediaId: upload("radar") },
        { id: "mirage-roof", name: "Roof", imageMediaId: upload("radar") },
      ],
    }),
  );
  await mutateAs(
    "owner",
    mutators.maps.create({
      id: "inferno",
      name: "Inferno",
      logoMediaId: upload("mapLogo"),
      radars: [{ id: "inferno-main", name: "Main", imageMediaId: upload("radar") }],
    }),
  );
});

afterAll(() => client.close());

test("Tactics persist drawings only for their Map and respect permissions", async () => {
  const drawing = {
    _tag: "Text" as const,
    radarId: "mirage-main",
    color: "#ffffff",
    at: { x: 0.25, y: 0.5 },
    text: "Wait",
    fontSize: 48,
  };
  const args = {
    id: "round",
    mapId: "mirage",
    name: "First round",
    side: "ct" as const,
    grenadeLineupIds: ["pinned"],
    description: "**Wait**",
    drawings: [drawing],
  };
  expect(await rejectionOf("viewer", mutators.tactics.create(args))).toBe("You can't add Tactics.");
  expect(await rejectionOf("owner", mutators.tactics.create(args))).toBe(
    "Choose distinct Grenade Lineups from this Map.",
  );
  await mutateAs(
    "owner",
    mutators.grenadeLineups.create(grenadeLineupArgs("pinned", newLandingSpot("pinned-landing"))),
  );
  await mutateAs("owner", mutators.tactics.create(args));
  const details = () =>
    zql.run(
      queries.tactics.byId.fn({
        args: { id: args.id },
        ctx: { location: "client", userID: "owner" },
      }),
    );
  expect(await details()).toMatchObject({
    createdById: "owner",
    links: [{ grenadeLineupId: "pinned" }],
  });
  expect(
    await rejectionOf(
      "owner",
      mutators.tactics.update({ ...args, drawings: [{ ...drawing, radarId: "inferno-main" }] }),
    ),
  ).toBe("Draw only on this Map's Radars.");
  await mutateAs(
    "owner",
    mutators.tactics.update({ ...args, name: "Revised", grenadeLineupIds: [] }),
  );
  expect(await details()).toMatchObject({ links: [] });
  await mutateAs("owner", mutators.grenadeLineups.delete({ id: "pinned" }));
  expect(await rejectionOf("mapper", mutators.maps.delete({ id: "mirage" }))).toBe(
    "Mirage has Tactics you can't delete.",
  );
  const read = (memberId = "owner") =>
    zql.run(
      queries.tactics.list.fn({
        args: { memberId },
        ctx: { location: "client", userID: "owner" },
      }),
    );
  expect(await read()).toMatchObject([
    { side: "ct", drawings: [drawing], map: { name: "Mirage" }, name: "Revised" },
  ]);
  expect(await read("viewer")).toEqual([]);
  expect(await rejectionOf("viewer", mutators.tactics.delete({ id: args.id }))).toBe(
    "You can't delete Tactics.",
  );
  await mutateAs("owner", mutators.tactics.delete({ id: args.id }));
  expect(await read()).toEqual([]);
});

describe("Grenade Lineups", () => {
  test("only Members who can add Grenade Lineups add them", async () => {
    expect(
      await rejectionOf(
        "player",
        mutators.grenadeLineups.create(grenadeLineupArgs("a", newLandingSpot("window"))),
      ),
    ).toBe("You can't add Grenade Lineups.");
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create(grenadeLineupArgs("a", newLandingSpot("window"))),
      ),
    ).toBeUndefined();
    const saved = await grenadeLineupById("a");
    expect(saved?.landingSpot?.name).toBe("Landing Spot window");
    expect(saved?.landingSpot?.radar?.map?.name).toBe("Mirage");
    expect(saved?.createdById).toBe("author");
    expect(saved?.images).toHaveLength(1);
  });

  test("Grenade Lineups share a Landing Spot", async () => {
    await mutateAs(
      "other",
      mutators.grenadeLineups.create(grenadeLineupArgs("b", existingLandingSpot("window"))),
    );
    const landingSpots = await landingSpotsOfMirage();
    expect(landingSpots.map((landingSpot) => landingSpot.id)).toEqual(["window"]);
    expect(landingSpots[0]?.grenadeLineups.map((grenadeLineup) => grenadeLineup.id)).toEqual([
      "a",
      "b",
    ]);
  });

  test("Map counts include only the Throw Position Radar and count", async () => {
    await mutateAs(
      "author",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("inferno-a", newLandingSpot("banana", "inferno-main")),
      ),
    );
    const counts = await zql.run(
      queries.grenadeLineups.countsByThrowRadar.fn({
        args: undefined,
        ctx: { location: "client", userID: "owner" },
      }),
    );
    expect(counts).toEqual([
      { throwRadarId: "inferno-main", count: 1 },
      { throwRadarId: "mirage-main", count: 2 },
    ]);
    await mutateAs("author", mutators.grenadeLineups.delete({ id: "inferno-a" }));
  });

  test("Landing Spots come with their Grenade Lineups' images, in order", async () => {
    const [first, second] = [upload("grenadeLineupImage"), upload("grenadeLineupImage")];
    await mutateAs(
      "author",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("ordered", existingLandingSpot("window"), {
          imageMediaIds: [second, first],
          videoMediaId: null,
        }),
      ),
    );
    const imagesOf = (
      landingSpots: ReadonlyArray<{
        readonly grenadeLineups: ReadonlyArray<{
          readonly id: string;
          readonly images: ReadonlyArray<{ readonly mediaId: string }>;
        }>;
      }>,
    ) =>
      landingSpots
        .flatMap((landingSpot) => landingSpot.grenadeLineups)
        .find((grenadeLineup) => grenadeLineup.id === "ordered")
        ?.images.map((image) => image.mediaId);
    const everyLandingSpot = await zql.run(
      queries.grenadeLineups.landingSpots.fn({
        args: undefined,
        ctx: { location: "client", userID: "owner" },
      }),
    );
    expect(imagesOf(everyLandingSpot)).toEqual([second, first]);
    expect(imagesOf(await landingSpotsOfMirage())).toEqual([second, first]);
    await mutateAs("author", mutators.grenadeLineups.delete({ id: "ordered" }));
  });

  test("a Grenade Lineup needs an image or a video, and at most 8 images", async () => {
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("empty", existingLandingSpot("window"), {
            imageMediaIds: [],
            videoMediaId: null,
          }),
        ),
      ),
    ).toBeDefined();
    const nine = Array.from({ length: 9 }, () => upload("grenadeLineupImage"));
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("many", existingLandingSpot("window"), {
            imageMediaIds: nine,
            videoMediaId: null,
          }),
        ),
      ),
    ).toBeDefined();
    const video = upload("grenadeLineupVideo");
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("video", existingLandingSpot("window"), {
            imageMediaIds: [],
            videoMediaId: video,
          }),
        ),
      ),
    ).toBeUndefined();
    expect(await attached(video)).toBe(true);
  });

  test("its author edits and deletes it, and others need the Permissions to", async () => {
    const rename = (by: string) =>
      rejectionOf(
        by,
        mutators.grenadeLineups.update({
          ...grenadeLineupArgs("a", existingLandingSpot("window")),
          name: `By ${by}`,
        }),
      );
    expect(await rename("other")).toBe("You can't edit this Grenade Lineup.");
    expect(await rename("author")).toBeUndefined();
    expect(await rename("editor")).toBeUndefined();
    expect((await grenadeLineupById("a"))?.name).toBe("By editor");
    expect(await rejectionOf("other", mutators.grenadeLineups.delete({ id: "a" }))).toBe(
      "You can't delete this Grenade Lineup.",
    );
  });

  test("saving replaces its images and video, and lets go of the ones it stopped using", async () => {
    const [first, second, third] = [
      upload("grenadeLineupImage"),
      upload("grenadeLineupImage"),
      upload("grenadeLineupImage"),
    ];
    const video = upload("grenadeLineupVideo");
    await mutateAs(
      "author",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("media", existingLandingSpot("window"), {
          imageMediaIds: [first, second],
          videoMediaId: video,
        }),
      ),
    );
    await mutateAs(
      "author",
      mutators.grenadeLineups.update(
        grenadeLineupArgs("media", existingLandingSpot("window"), {
          imageMediaIds: [third, second],
          videoMediaId: null,
        }),
      ),
    );
    expect((await grenadeLineupById("media"))?.images.map((image) => image.mediaId)).toEqual([
      third,
      second,
    ]);
    expect(await attached(first)).toBe(false);
    expect(await attached(video)).toBe(false);
    expect(await attached(third)).toBe(true);

    await mutateAs("author", mutators.grenadeLineups.delete({ id: "media" }));
    expect(await attached(second)).toBe(false);
    expect(await attached(third)).toBe(false);
    expect(await zql.run(builder.grenadeLineupImage.where("grenadeLineupId", "media"))).toEqual([]);
  });

  test("an image of one Grenade Lineup can't be taken by another", async () => {
    const image = upload("grenadeLineupImage");
    await mutateAs(
      "author",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("first", existingLandingSpot("window"), {
          imageMediaIds: [image],
          videoMediaId: null,
        }),
      ),
    );
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("second", existingLandingSpot("window"), {
            imageMediaIds: [image],
            videoMediaId: null,
          }),
        ),
      ),
    ).toBe("That upload can't be used here. Upload the file again.");
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("video-as-image", existingLandingSpot("window"), {
            imageMediaIds: [upload("grenadeLineupVideo")],
            videoMediaId: null,
          }),
        ),
      ),
    ).toBe("That upload can't be used here. Upload the file again.");
  });

  test("throws from any Radar of the Landing Spot's Map, but not from another Map", async () => {
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupArgs("from-roof", existingLandingSpot("window")),
          throwPosition: { radarId: "mirage-roof", x: 0.1, y: 0.9 },
        }),
      ),
    ).toBeUndefined();
    expect((await grenadeLineupById("from-roof"))?.throwRadarId).toBe("mirage-roof");
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupArgs("from-inferno", newLandingSpot("banana")),
          throwPosition: { radarId: "inferno-main", x: 0.1, y: 0.9 },
        }),
      ),
    ).toBe("Throw from the same Map as the Landing Spot.");
    expect(await zql.run(builder.landingSpot.where("id", "banana").one())).toBeUndefined();
  });

  test("describes the movement in the Member's own words with Other only", async () => {
    const other = {
      ...grenadeLineupArgs("crouch-jump", existingLandingSpot("window")),
      movement: "other" as const,
    };
    expect(
      await rejectionOf(
        "author",
        mutators.grenadeLineups.create({ ...other, otherMovement: "Crouch-jumping" }),
      ),
    ).toBeUndefined();
    expect((await grenadeLineupById("crouch-jump"))?.otherMovement).toBe("Crouch-jumping");

    await expect(
      rejectionOf(
        "author",
        mutators.grenadeLineups.create({ ...other, id: "undescribed", otherMovement: null }),
      ),
    ).resolves.toContain("Describe the movement.");
    await expect(
      rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupArgs("standing", existingLandingSpot("window")),
          otherMovement: "Crouch-jumping",
        }),
      ),
    ).resolves.toContain("Only describe the movement when it's Other.");
  });

  test("a Landing Spot goes with its last Grenade Lineup", async () => {
    await mutateAs(
      "author",
      mutators.grenadeLineups.create(grenadeLineupArgs("lonely", newLandingSpot("jungle"))),
    );
    await mutateAs(
      "author",
      mutators.grenadeLineups.update(grenadeLineupArgs("lonely", newLandingSpot("connector"))),
    );
    expect(await zql.run(builder.landingSpot.where("id", "jungle").one())).toBeUndefined();
    await mutateAs("author", mutators.grenadeLineups.delete({ id: "lonely" }));
    expect(await zql.run(builder.landingSpot.where("id", "connector").one())).toBeUndefined();
    expect(await zql.run(builder.landingSpot.where("id", "window").one())).toBeDefined();
  });

  test("a Radar with Grenade Lineups can't be removed, and deleting its Map deletes them", async () => {
    expect(
      await rejectionOf(
        "owner",
        mutators.maps.update({
          id: "mirage",
          radars: [{ id: "mirage-other", name: "Other", imageMediaId: upload("radar") }],
        }),
      ),
    ).toBe("The Radar Main has Grenade Lineups. Delete them first.");
    expect(
      await rejectionOf(
        "owner",
        mutators.maps.update({
          id: "mirage",
          radars: [{ id: "mirage-main", name: "Main", imageMediaId: upload("radar") }],
        }),
      ),
    ).toBe("The Radar Roof has Grenade Lineups. Delete them first.");

    expect(await rejectionOf("mapper", mutators.maps.delete({ id: "mirage" }))).toBe(
      "Mirage has Grenade Lineups you can't delete.",
    );

    const image = (await grenadeLineupById("b"))!.images[0]!.mediaId;
    await mutateAs("owner", mutators.maps.delete({ id: "mirage" }));
    expect(await zql.run(builder.landingSpot)).toEqual([]);
    expect(await zql.run(builder.grenadeLineup)).toEqual([]);
    expect(await attached(image)).toBe(false);
  });
});

describe("a Grenade Lineup thrown from another Radar than its Landing Spot's", () => {
  beforeAll(async () => {
    await mutateAs(
      "owner",
      mutators.maps.create({
        id: "nuke",
        name: "Nuke",
        logoMediaId: upload("mapLogo"),
        radars: [
          { id: "nuke-upper", name: "Upper", imageMediaId: upload("radar") },
          { id: "nuke-lower", name: "Lower", imageMediaId: upload("radar") },
        ],
      }),
    );
    await mutateAs(
      "author",
      mutators.grenadeLineups.create({
        ...grenadeLineupArgs("vent", newLandingSpot("ramp", "nuke-lower")),
        throwPosition: { radarId: "nuke-upper", x: 0.4, y: 0.6 },
      }),
    );
  });

  test("keeps the Radar it's thrown from from being removed", async () => {
    expect(
      await rejectionOf(
        "owner",
        mutators.maps.update({
          id: "nuke",
          radars: [{ id: "nuke-lower", name: "Lower", imageMediaId: upload("radar") }],
        }),
      ),
    ).toBe("The Radar Upper has Grenade Lineups. Delete them first.");
    expect(await zql.run(builder.radar.where("id", "nuke-upper").one())).toBeDefined();
  });

  test("is deleted with its Map, before the Radar it's thrown from", async () => {
    expect(await rejectionOf("owner", mutators.maps.delete({ id: "nuke" }))).toBeUndefined();
    expect(await grenadeLineupById("vent")).toBeUndefined();
    expect(await zql.run(builder.landingSpot.where("id", "ramp").one())).toBeUndefined();
    expect(await zql.run(builder.radar.where("mapId", "nuke"))).toEqual([]);
  });
});

test("Map deletion checks every creator and rolls back all content and media with the Zero transaction", async () => {
  await mutateAs("owner", mutators.members.addRole({ userId: "mapper", roleId: "authors" }));
  const logo = upload("mapLogo");
  const radar = upload("radar");
  await mutateAs(
    "owner",
    mutators.maps.create({
      id: "vertigo",
      name: "Vertigo",
      logoMediaId: logo,
      radars: [{ id: "vertigo-main", name: "Main", imageMediaId: radar }],
    }),
  );
  const images = [upload("grenadeLineupImage"), upload("grenadeLineupImage")];
  const video = upload("grenadeLineupVideo");
  await mutateAs(
    "mapper",
    mutators.grenadeLineups.create(
      grenadeLineupArgs("own", newLandingSpot("stairs", "vertigo-main"), {
        imageMediaIds: images,
        videoMediaId: video,
      }),
    ),
  );
  await mutateAs(
    "other",
    mutators.grenadeLineups.create({
      ...grenadeLineupArgs("another", existingLandingSpot("stairs")),
      throwPosition: { radarId: "vertigo-main", x: 0.1, y: 0.9 },
    }),
  );
  const request = mutators.maps.delete({ id: "vertigo" });
  expect(await rejectionOf("mapper", request)).toBe(
    "Vertigo has Grenade Lineups you can't delete.",
  );
  await client.query(`update grenade_lineup set created_by_id = null where id = 'another'`);
  expect(await rejectionOf("mapper", request)).toBe(
    "Vertigo has Grenade Lineups you can't delete.",
  );
  await mutateAs("owner", mutators.grenadeLineups.delete({ id: "another" }));

  await expect(
    zql.transaction(async (tx) => {
      await Effect.runPromise(
        runMutationWithFreshAccess(
          tx,
          UserId.make("mapper"),
          request.mutator.mutatorName,
          request.args,
        ),
      );
      expect(await tx.run(builder.map.where("id", "vertigo").one())).toBeUndefined();
      throw new Error("Abort the transaction");
    }),
  ).rejects.toThrow("Abort the transaction");
  expect((await grenadeLineupById("own"))?.images).toHaveLength(2);
  const media = [logo, radar, ...images, video];
  for (const id of media) expect(await attached(id)).toBe(true);

  await mutateAs("mapper", request);
  await mutateAs("mapper", request);
  expect(await grenadeLineupById("own")).toBeUndefined();
  for (const id of media) expect(await attached(id)).toBe(false);
  const otherMap = await zql.run(builder.map.where("id", "inferno").one());
  expect(otherMap && (await attached(otherMap.logoMediaId))).toBe(true);
});

describe("viewing Grenade Lineups", () => {
  test("needs View Grenade Lineups, which adding, editing or deleting them implies", async () => {
    const serverQueryAs = async (id: string) => {
      const userID = UserId.make(id);
      const ctx = {
        location: "server",
        userID,
        access: await Effect.runPromise(loadAccess(zql, userID)),
      } as const;
      return zql.run(queries.grenadeLineups.byId.fn({ args: { id: "visible" }, ctx }));
    };
    await mutateAs(
      "owner",
      mutators.maps.create({
        id: "nuke",
        name: "Nuke",
        logoMediaId: upload("mapLogo"),
        radars: [{ id: "nuke-upper", name: "Upper", imageMediaId: upload("radar") }],
      }),
    );
    await mutateAs(
      "author",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("visible", newLandingSpot("outside", "nuke-upper")),
      ),
    );
    const serverLandingSpotsAs = async (id: string, allowed: boolean) => {
      const userID = UserId.make(id);
      const ctx = {
        location: "server",
        userID,
        access: await Effect.runPromise(loadAccess(zql, userID)),
      } as const;
      const counts = await zql.run(
        queries.grenadeLineups.countsByThrowRadar.fn({ args: undefined, ctx }),
      );
      const onMap = await zql.run(
        queries.grenadeLineups.landingSpotsOfMap.fn({ args: { mapId: "nuke" }, ctx }),
      );
      if (allowed) {
        expect(counts).toContainEqual({ throwRadarId: "nuke-upper", count: 1 });
        expect(onMap[0]?.grenadeLineups[0]?.id).toBe("visible");
      } else {
        expect(counts).toEqual([]);
        expect(onMap).toEqual([]);
      }
      return zql.run(queries.grenadeLineups.landingSpots.fn({ args: undefined, ctx }));
    };
    expect(await serverQueryAs("player")).toBeUndefined();
    expect(await serverLandingSpotsAs("player", false)).toEqual([]);
    for (const userID of ["viewer", "author", "editor", "owner"]) {
      expect((await serverQueryAs(userID))?.name).toBe("Grenade Lineup visible");
      expect(
        (await serverLandingSpotsAs(userID, true)).map((landingSpot) => landingSpot.id),
      ).toContain("outside");
    }
    const grant = { userId: "viewer", roleId: "viewers" };
    await mutateAs("owner", mutators.members.removeRole(grant));
    try {
      expect(await serverQueryAs("viewer")).toBeUndefined();
      expect(await serverLandingSpotsAs("viewer", false)).toEqual([]);
    } finally {
      await mutateAs("owner", mutators.members.addRole(grant));
    }
  });
});

describe("a Member Profile", () => {
  const serverContextOf = async (id: string) => {
    const userID = UserId.make(id);
    return {
      location: "server",
      userID,
      access: await Effect.runPromise(loadAccess(zql, userID)),
    } as const;
  };

  beforeAll(async () => {
    for (const map of ["ancient", "anubis"]) {
      await mutateAs(
        "owner",
        mutators.maps.create({
          id: map,
          name: map,
          logoMediaId: upload("mapLogo"),
          radars: [{ id: `${map}-main`, name: "Main", imageMediaId: upload("radar") }],
        }),
      );
    }
  });

  test("lists the Grenade Lineups its Member added, newest first, to those who can view them", async () => {
    await mutateAs(
      "other",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("by-other-old", newLandingSpot("temple", "ancient-main")),
      ),
    );
    await mutateAs(
      "other",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("by-other-new", newLandingSpot("canal", "anubis-main")),
      ),
    );
    const byOtherAs = async (viewer: string) =>
      zql.run(
        queries.grenadeLineups.byCreator.fn({
          args: { memberId: "other" },
          ctx: await serverContextOf(viewer),
        }),
      );

    const listed = await byOtherAs("viewer");
    const added = listed.filter((grenadeLineup) => grenadeLineup.id.startsWith("by-other"));
    expect(added.map((grenadeLineup) => grenadeLineup.id)).toEqual([
      "by-other-new",
      "by-other-old",
    ]);
    expect(listed.every((grenadeLineup) => grenadeLineup.createdById === "other")).toBe(true);
    expect(added[0]?.landingSpot?.radar?.map?.name).toBe("anubis");
    expect(added[0]?.images).toHaveLength(1);
    expect(await byOtherAs("player")).toEqual([]);
  });

  test("shows a Member to those who can view Members, and to that Member", async () => {
    const memberAs = async (viewer: string) =>
      zql.run(
        queries.members.byId.fn({ args: { id: "author" }, ctx: await serverContextOf(viewer) }),
      );
    expect((await memberAs("author"))?.name).toBe("Author");
    expect((await memberAs("owner"))?.name).toBe("Author");
    expect(await memberAs("player")).toBeUndefined();
  });
});
