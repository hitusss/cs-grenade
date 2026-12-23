import type { Permission } from "@cs-grenade/contracts/access";

import { assert, it, afterAll, beforeAll, describe } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array, Effect } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { loadAccess } from "../src/access/load.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { zql as builder } from "../src/schema.ts";
import { makeZero } from "./zero.ts";

const { client, zql, mutateAs, rejectionOf, upload, attached, uploadAs, nextMediaId } = makeZero();

const radar = ({
  id,
  name,
  imageMediaId = upload("radar"),
}: {
  readonly id: string;
  readonly name: string;
  readonly imageMediaId?: string;
}) => ({
  id,
  name,
  imageMediaId,
});

const mapWith = ({
  id,
  name,
  radars = [radar({ id: `${id}-main`, name: "Main" })],
  logoMediaId = upload("mapLogo"),
}: {
  readonly id: string;
  readonly name: string;
  readonly radars?: ReadonlyArray<ReturnType<typeof radar>>;
  readonly logoMediaId?: string;
}) => mutators.maps.create({ id, name, logoMediaId, radars });

const mapById = (id: string) =>
  zql.run(queries.maps.byId.fn({ args: { id }, ctx: { location: "client", userID: "owner" } }));

const radarNames = async (id: string) => {
  const map = await mapById(id);
  assert.isDefined(map);

  return Array.map(map.radars, (radar) => `${radar.id}:${radar.name}`);
};

beforeAll(() =>
  Effect.gen(function* () {
    yield* Effect.promise(() =>
      client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('mapper', 'Mapper', 'mapper@test'),
      ('player', 'Player', 'player@test'), ('viewer', 'Viewer', 'viewer@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `),
    );
    const permissions: globalThis.Array<Permission> = ["map.create", "map.update"];
    yield* mutateAs("owner", mutators.roles.create({ id: "mappers", name: "Mappers" }));
    yield* mutateAs("owner", mutators.roles.update({ id: "mappers", permissions }));
    yield* mutateAs("owner", mutators.members.addRole({ userId: "mapper", roleId: "mappers" }));
    yield* mutateAs("owner", mutators.roles.create({ id: "viewers", name: "Viewers" }));
    yield* mutateAs("owner", mutators.roles.update({ id: "viewers", permissions: ["map.read"] }));
    yield* mutateAs("owner", mutators.members.addRole({ userId: "viewer", roleId: "viewers" }));
  }),
);

afterAll(() => client.close());

describe("Maps", () => {
  it.effect("only Members with the Map Permissions create, edit and delete them", () =>
    Effect.gen(function* () {
      const playerDenied = yield* rejectionOf("player", mapWith({ id: "mirage", name: "Mirage" }));
      deepStrictEqual(playerDenied, Rejection.cases.CannotCreateMap.make({ mapId: "mirage" }));

      const mapperResult = yield* rejectionOf("mapper", mapWith({ id: "mirage", name: "Mirage" }));
      assert.isUndefined(mapperResult);

      const editDenied = yield* rejectionOf(
        "player",
        mutators.maps.update({ id: "mirage", expectedVersion: 1, name: "X" }),
      );
      deepStrictEqual(editDenied, Rejection.cases.CannotEditMap.make({ mapId: "mirage" }));

      const deleteDenied = yield* rejectionOf("mapper", mutators.maps.delete({ id: "mirage" }));
      deepStrictEqual(deleteDenied, Rejection.cases.CannotDeleteMap.make({ mapId: "mirage" }));

      const map = yield* Effect.promise(() => mapById("mirage"));
      assert.strictEqual(map?.name, "Mirage");
    }),
  );

  it.effect("two Maps can't share a name, whatever its case", () =>
    Effect.gen(function* () {
      const duplicateName = yield* rejectionOf(
        "owner",
        mapWith({ id: "mirage-2", name: "MIRAGE" }),
      );
      deepStrictEqual(
        duplicateName,
        Rejection.cases.MapNameTaken.make({ mapId: "mirage-2", name: "MIRAGE" }),
      );

      yield* mutateAs("owner", mapWith({ id: "inferno", name: "Inferno" }));
      const conflictingUpdate = yield* rejectionOf(
        "owner",
        mutators.maps.update({ id: "inferno", expectedVersion: 1, name: "mirage" }),
      );
      deepStrictEqual(
        conflictingUpdate,
        Rejection.cases.MapNameTaken.make({ mapId: "inferno", name: "mirage" }),
      );

      const caseChange = yield* rejectionOf(
        "owner",
        mutators.maps.update({ id: "inferno", expectedVersion: 1, name: "INFERNO" }),
      );
      assert.isUndefined(caseChange);
    }),
  );

  it.effect("a Map needs at least one Radar, each with its own name", () =>
    Effect.gen(function* () {
      const noRadars = yield* rejectionOf(
        "owner",
        mapWith({ id: "empty", name: "Empty", radars: [] }),
      );
      assert.isDefined(noRadars);

      const duplicateRadars = yield* rejectionOf(
        "owner",
        mapWith({
          id: "twins",
          name: "Twins",
          radars: [
            radar({ id: "twins-a", name: "Upper" }),
            radar({ id: "twins-b", name: "upper" }),
          ],
        }),
      );
      deepStrictEqual(
        duplicateRadars,
        Rejection.cases.DuplicateRadarNames.make({ mapId: "twins" }),
      );

      const emptyMap = yield* Effect.promise(() => mapById("empty"));
      assert.isUndefined(emptyMap);

      const twinsMap = yield* Effect.promise(() => mapById("twins"));
      assert.isUndefined(twinsMap);
    }),
  );

  it.effect("saving Radars keeps, renames, reorders, adds and deletes them as listed", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "owner",
        mapWith({
          id: "nuke",
          name: "Nuke",
          radars: [
            radar({ id: "nuke-upper", name: "Upper" }),
            radar({ id: "nuke-lower", name: "Lower" }),
          ],
        }),
      );
      const names = yield* Effect.promise(() => radarNames("nuke"));
      assert.deepEqual(names, ["nuke-upper:Upper", "nuke-lower:Lower"]);

      yield* mutateAs(
        "mapper",
        mutators.maps.update({
          id: "nuke",
          expectedVersion: 1,
          radars: [
            radar({ id: "nuke-lower", name: "Lower floor" }),
            radar({ id: "nuke-roof", name: "Roof" }),
          ],
        }),
      );
      const updatedNames = yield* Effect.promise(() => radarNames("nuke"));
      assert.deepEqual(updatedNames, ["nuke-lower:Lower floor", "nuke-roof:Roof"]);
    }),
  );

  it.effect("saving over someone else's change is refused and keeps the Radar they added", () =>
    Effect.gen(function* () {
      const main = radar({ id: "cache-main", name: "Main" });
      const added = radar({ id: "cache-roof", name: "Roof" });
      yield* mutateAs("mapper", mapWith({ id: "cache", name: "Cache", radars: [main] }));
      yield* mutateAs(
        "mapper",
        mutators.maps.update({ id: "cache", expectedVersion: 1, radars: [main, added] }),
      );

      const staleUpdate = yield* rejectionOf(
        "owner",
        mutators.maps.update({
          id: "cache",
          expectedVersion: 1,
          name: "Overwritten",
          radars: [main],
        }),
      );
      deepStrictEqual(staleUpdate, Rejection.cases.StaleMap.make({ mapId: "cache" }));

      const map = yield* Effect.promise(() => mapById("cache"));
      assert.strictEqual(map?.name, "Cache");
      const names = yield* Effect.promise(() => radarNames("cache"));
      assert.deepEqual(names, ["cache-main:Main", "cache-roof:Roof"]);
      const addedAttached = yield* Effect.promise(() => attached(added.imageMediaId));
      assert.strictEqual(addedAttached, true);
    }),
  );

  it.effect("a Radar of another Map can't be taken over", () =>
    Effect.gen(function* () {
      const radarTaken = yield* rejectionOf(
        "owner",
        mutators.maps.update({
          id: "inferno",
          expectedVersion: 2,
          radars: [radar({ id: "nuke-roof", name: "Stolen" })],
        }),
      );
      deepStrictEqual(radarTaken, Rejection.cases.RadarOnAnotherMap.make({ mapId: "inferno" }));

      const retainedNames = yield* Effect.promise(() => radarNames("nuke"));
      assert.isDefined(retainedNames);
      assert.include(retainedNames, "nuke-roof:Roof");
    }),
  );

  it.effect("a Map's id can't be reused, which would mix in another Map's Radars", () =>
    Effect.gen(function* () {
      const duplicateId = yield* rejectionOf("owner", mapWith({ id: "nuke", name: "Nuke 2" }));
      deepStrictEqual(duplicateId, Rejection.cases.DuplicateMap.make({ mapId: "nuke" }));
    }),
  );

  it.effect("deleting a Map deletes its Radars", () =>
    Effect.gen(function* () {
      yield* mutateAs("owner", mutators.maps.delete({ id: "nuke" }));
      const deletedMap = yield* Effect.promise(() => mapById("nuke"));
      assert.isUndefined(deletedMap);

      const rows = yield* Effect.promise(() => zql.run(builder.radar.where("mapId", "nuke")));
      assert.deepEqual(rows, []);
    }),
  );

  it.effect("refuses a Media id that isn't one the server gives out", () =>
    Effect.gen(function* () {
      const bad = mutators.maps.create({
        id: "bad",
        name: "Bad",
        logoMediaId: "../../etc/passwd",
        radars: [radar({ id: "bad-main", name: "Main" })],
      });
      const invalidLogo = yield* rejectionOf("owner", bad);
      assert.isDefined(invalidLogo);
    }),
  );
});

describe("viewing Maps", () => {
  const serverQueryAs = Effect.fnUntraced(function* (id: string) {
    const userID = UserId.make(id);
    const access = yield* loadAccess(zql, userID);
    const ctx = { location: "server", userID, access } as const;
    const list = yield* Effect.promise(() =>
      zql.run(queries.maps.list.fn({ args: undefined, ctx })),
    );
    const one = yield* Effect.promise(() =>
      zql.run(queries.maps.byId.fn({ args: { id: "mirage" }, ctx })),
    );

    return { list, one };
  });

  it.effect("needs View Maps, which creating, editing or deleting Maps implies", () =>
    Effect.gen(function* () {
      const player = yield* serverQueryAs("player");
      assert.deepEqual(player.list, []);
      assert.isUndefined(player.one);

      for (const userID of ["viewer", "mapper", "owner"]) {
        const member = yield* serverQueryAs(userID);
        assert.include(
          Array.map(member.list, (map) => map.name),
          "Mirage",
        );
        assert.isDefined(member.one);
        assert.isTrue(Array.isReadonlyArrayNonEmpty(member.one.radars));
      }
    }),
  );
});

describe("media of Maps", () => {
  it.effect("saving a Map keeps the logo and Radars it uses, and lets go of replaced ones", () =>
    Effect.gen(function* () {
      const logo = upload("mapLogo");
      const upper = radar({ id: "vertigo-upper", name: "Upper" });
      const lower = radar({ id: "vertigo-lower", name: "Lower" });
      yield* mutateAs(
        "mapper",
        mapWith({ id: "vertigo", name: "Vertigo", radars: [upper, lower], logoMediaId: logo }),
      );
      for (const id of [logo, upper.imageMediaId, lower.imageMediaId]) {
        const isAttached = yield* Effect.promise(() => attached(id));
        assert.strictEqual(isAttached, true);
      }

      const newLogo = upload("mapLogo");
      const newUpper = radar({ id: "vertigo-upper", name: "Upper" });
      yield* mutateAs(
        "mapper",
        mutators.maps.update({
          id: "vertigo",
          expectedVersion: 1,
          logoMediaId: newLogo,
          radars: [newUpper],
        }),
      );
      const newLogoAttached = yield* Effect.promise(() => attached(newLogo));
      assert.strictEqual(newLogoAttached, true);

      const newRadarAttached = yield* Effect.promise(() => attached(newUpper.imageMediaId));
      assert.strictEqual(newRadarAttached, true);
      for (const id of [logo, upper.imageMediaId, lower.imageMediaId]) {
        const replacedAttachment = yield* Effect.promise(() => attached(id));
        assert.strictEqual(replacedAttachment, false);
      }

      yield* mutateAs("owner", mutators.maps.delete({ id: "vertigo" }));
      const logoAfterDeletion = yield* Effect.promise(() => attached(newLogo));
      assert.strictEqual(logoAfterDeletion, false);

      const radarAfterDeletion = yield* Effect.promise(() => attached(newUpper.imageMediaId));
      assert.strictEqual(radarAfterDeletion, false);
    }),
  );

  it.effect(
    "in the browser, which never receives media rows, saving a Map leaves its uploads to the server",
    () =>
      Effect.gen(function* () {
        const logo = upload("mapLogo");
        const main = radar({ id: "overpass-main", name: "Main" });
        yield* Effect.promise(() => uploadAs("mapper"));
        yield* Effect.promise(() =>
          zql.transaction((tx) =>
            mutators.maps.create.fn({
              args: { id: "overpass", name: "Overpass", logoMediaId: logo, radars: [main] },
              tx,
              ctx: { location: "client", userID: "mapper" },
            }),
          ),
        );
        const optimisticNames = yield* Effect.promise(() => radarNames("overpass"));
        assert.deepEqual(optimisticNames, ["overpass-main:Main"]);

        const optimisticLogo = yield* Effect.promise(() => attached(logo));
        assert.strictEqual(optimisticLogo, false);

        const optimisticRadar = yield* Effect.promise(() => attached(main.imageMediaId));
        assert.strictEqual(optimisticRadar, false);
      }),
  );

  it.effect("optimistic Map deletion removes the local rows without detaching media", () =>
    Effect.gen(function* () {
      const logo = upload("mapLogo");
      const main = radar({ id: "train-main", name: "Main" });
      yield* mutateAs(
        "owner",
        mapWith({ id: "train", name: "Train", radars: [main], logoMediaId: logo }),
      );
      const image = upload("grenadeLineupImage");
      const video = upload("grenadeLineupVideo");
      yield* mutateAs(
        "owner",
        mutators.grenadeLineups.create({
          id: "train-smoke",
          landingSpot: LandingSpotChoice.cases.New.make({
            id: LandingSpotId.make("train-connector"),
            radarId: RadarId.make(main.id),
            name: "Connector",
            x: 0.5,
            y: 0.25,
          }),
          name: "Connector smoke",
          grenade: "smoke",
          side: "t",
          throwPosition: { radarId: main.id, x: 0.1, y: 0.9 },
          mouseButton: "left",
          jumpThrow: false,
          movement: "standing",
          otherMovement: null,
          airTime: null,
          description: "Aim at the antenna.",
          media: { imageMediaIds: [image], videoMediaId: video },
        }),
      );
      yield* Effect.promise(() =>
        zql.transaction(async (tx) => {
          // Zero's client store has no foreign keys, so this keeps Postgres from cascading.
          await tx.dbTransaction.query("set local session_replication_role = replica", []);
          await mutators.maps.delete.fn({
            args: { id: "train" },
            tx,
            ctx: { location: "client", userID: "owner" },
          });
        }),
      );
      const optimisticMap = yield* Effect.promise(() => mapById("train"));
      assert.isUndefined(optimisticMap);

      const remainingRadars = yield* Effect.promise(() =>
        zql.run(builder.radar.where("mapId", "train")),
      );
      assert.deepEqual(remainingRadars, []);

      const remainingLandingSpots = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "train-connector")),
      );
      assert.deepEqual(remainingLandingSpots, []);

      const remainingGrenadeLineups = yield* Effect.promise(() =>
        zql.run(builder.grenadeLineup.where("id", "train-smoke")),
      );
      assert.deepEqual(remainingGrenadeLineups, []);

      const remainingImages = yield* Effect.promise(() =>
        zql.run(builder.grenadeLineupImage.where("grenadeLineupId", "train-smoke")),
      );
      assert.deepEqual(remainingImages, []);

      for (const mediaId of [logo, main.imageMediaId, image, video]) {
        const stillAttached = yield* Effect.promise(() => attached(mediaId));
        assert.strictEqual(stillAttached, true);
      }
    }),
  );

  it.effect("an upload is only used by its uploader, once, where its kind belongs", () =>
    Effect.gen(function* () {
      const othersLogo = upload("mapLogo");
      yield* Effect.promise(() => uploadAs("owner"));
      const otherUploader = yield* rejectionOf(
        "mapper",
        mapWith({ id: "anubis", name: "Anubis", logoMediaId: othersLogo }),
      );
      deepStrictEqual(
        otherUploader,
        Rejection.cases.UnavailableUpload.make({ mediaId: othersLogo, expected: "mapLogo" }),
      );

      const radarAsLogo = upload("radar");
      const wrongKind = yield* rejectionOf(
        "mapper",
        mapWith({ id: "anubis", name: "Anubis", logoMediaId: radarAsLogo }),
      );
      deepStrictEqual(
        wrongKind,
        Rejection.cases.WrongUploadKind.make({
          mediaId: radarAsLogo,
          expected: "mapLogo",
          actual: "radar",
        }),
      );

      const missingLogo = nextMediaId();
      const missingUpload = yield* rejectionOf(
        "mapper",
        mapWith({ id: "anubis", name: "Anubis", logoMediaId: missingLogo }),
      );
      deepStrictEqual(
        missingUpload,
        Rejection.cases.UnavailableUpload.make({ mediaId: missingLogo, expected: "mapLogo" }),
      );

      const logo = upload("mapLogo");
      yield* mutateAs("mapper", mapWith({ id: "anubis", name: "Anubis", logoMediaId: logo }));
      const usedUpload = yield* rejectionOf(
        "mapper",
        mapWith({ id: "ancient", name: "Ancient", logoMediaId: logo }),
      );
      deepStrictEqual(
        usedUpload,
        Rejection.cases.UploadAlreadyAttached.make({ mediaId: logo, expected: "mapLogo" }),
      );

      const rejectedMap = yield* Effect.promise(() => mapById("ancient"));
      assert.isUndefined(rejectedMap);
    }),
  );
});
