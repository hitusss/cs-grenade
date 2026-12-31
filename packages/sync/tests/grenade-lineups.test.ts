import type { Permission } from "@cs-grenade/contracts/access";

import { assert, it, afterAll, beforeAll, describe } from "@effect/vitest";
import { assertNone, assertSome, deepStrictEqual } from "@effect/vitest/utils";
import { InputValidationError } from "@rocicorp/zero";
import { Array, Effect, Option, pipe } from "effect";
import { TestClock } from "effect/testing";

import { UserId } from "@cs-grenade/contracts/auth";
import {
  LandingSpotId,
  LandingSpotChoice,
  extraOtherMovementMessage,
  missingOtherMovementMessage,
} from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { loadAccess } from "../src/access/load.ts";
import { RadarUse } from "../src/maps/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { zql as builder } from "../src/schema.ts";
import { TransactionAborted, makeZero } from "./zero.ts";

const {
  client,
  zql,
  runTransaction,
  mutateAs,
  rejectionOf,
  upload,
  attached,
  grenadeLineupWithMedia,
  mapUpdateRejectionOf,
} = makeZero();

const newLandingSpot = (
  id: string,
  { radarId = "mirage-main" }: { readonly radarId?: string } = {},
): LandingSpotChoice =>
  LandingSpotChoice.cases.New.make({
    id: LandingSpotId.make(id),
    radarId: RadarId.make(radarId),
    name: `Landing Spot ${id}`,
    x: 0.5,
    y: 0.25,
  });

const existingLandingSpot = (id: string): LandingSpotChoice =>
  LandingSpotChoice.cases.Existing.make({
    id: LandingSpotId.make(id),
  });

const grenadeLineupById = (id: string) =>
  zql.run(
    queries.grenadeLineups.byId.fn({ args: { id }, ctx: { location: "client", userId: "owner" } }),
  );

const landingSpotsOfMirage = () =>
  zql.run(
    queries.grenadeLineups.landingSpotsOfMap.fn({
      args: { mapId: "mirage" },
      ctx: { location: "client", userId: "owner" },
    }),
  );

beforeAll(() =>
  Effect.gen(function* () {
    yield* Effect.promise(() =>
      client.exec(`
    insert into "user" (id, name, email) values
      ('owner', 'Owner', 'owner@test'), ('author', 'Author', 'author@test'),
      ('other', 'Other', 'other@test'), ('editor', 'Editor', 'editor@test'),
      ('viewer', 'Viewer', 'viewer@test'), ('player', 'Player', 'player@test'),
      ('mapper', 'Mapper', 'mapper@test');
    insert into instance (owner_id) values ('owner');
    insert into role (id, name, rank) values ('everyone', '@everyone', 0);
  `),
    );
    const roles: globalThis.Array<
      [string, globalThis.Array<Permission>, globalThis.Array<string>]
    > = [
      ["authors", ["grenadeLineup.create"], ["author", "other"]],
      ["editors", ["grenadeLineup.update", "grenadeLineup.delete"], ["editor"]],
      ["viewers", ["grenadeLineup.read"], ["viewer"]],
      ["mappers", ["map.delete", "map.update"], ["mapper"]],
    ];
    for (const [id, permissions, members] of roles) {
      yield* mutateAs("owner", mutators.roles.create({ id, name: id }));
      yield* mutateAs(
        "owner",
        mutators.roles.update({ id, permissions: { added: permissions, removed: [] } }),
      );
      for (const userId of members) {
        yield* mutateAs("owner", mutators.members.addRole({ userId, roleId: id }));
      }
    }
    yield* mutateAs(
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
    yield* mutateAs(
      "owner",
      mutators.maps.create({
        id: "inferno",
        name: "Inferno",
        logoMediaId: upload("mapLogo"),
        radars: [{ id: "inferno-main", name: "Main", imageMediaId: upload("radar") }],
      }),
    );
  }),
);

afterAll(() => client.close());

describe("Grenade Lineups", () => {
  it.effect("only Members who can add Grenade Lineups add them", () =>
    Effect.gen(function* () {
      const playerDenied = yield* rejectionOf(
        "player",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("a", { landingSpot: newLandingSpot("window") }),
        ),
      );
      assertSome(
        playerDenied,
        Rejection.cases.CannotCreateGrenadeLineup.make({ grenadeLineupId: "a" }),
      );

      const authorResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("a", { landingSpot: newLandingSpot("window") }),
        ),
      );
      assertNone(authorResult);

      const saved = yield* Effect.promise(() => grenadeLineupById("a"));
      assert.strictEqual(saved?.landingSpot?.name, "Landing Spot window");
      assert.strictEqual(saved?.landingSpot?.radar?.map?.name, "Mirage");
      assert.strictEqual(saved?.createdById, "author");
      assert.strictEqual(saved?.images.length, 1);
    }),
  );

  it.effect("Grenade Lineups share a Landing Spot", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "other",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("b", { landingSpot: existingLandingSpot("window") }),
        ),
      );
      const landingSpots = yield* Effect.promise(() => landingSpotsOfMirage());
      assert.deepEqual(
        Array.map(landingSpots, (landingSpot) => landingSpot.id),
        ["window"],
      );
      assert.deepEqual(
        Array.map(landingSpots[0]?.grenadeLineups ?? [], (grenadeLineup) => grenadeLineup.id),
        ["a", "b"],
      );
    }),
  );

  it.effect("Landing Spots come with their Grenade Lineups' images, in order", () =>
    Effect.gen(function* () {
      const [first, second] = [upload("grenadeLineupImage"), upload("grenadeLineupImage")];
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("ordered", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [second, first],
              videoMediaId: null,
            },
          }),
        ),
      );
      const landingSpots = yield* Effect.promise(() => landingSpotsOfMirage());
      const listed = yield* Effect.promise(() =>
        zql.run(
          queries.grenadeLineups.list.fn({
            args: {},
            ctx: { location: "client", userId: "owner" },
          }),
        ),
      );
      const onMap = Array.flatMap(landingSpots, (landingSpot) => landingSpot.grenadeLineups);
      for (const grenadeLineups of [onMap, listed]) {
        const images = pipe(
          grenadeLineups,
          Array.findFirst((grenadeLineup) => grenadeLineup.id === "ordered"),
          Option.map((grenadeLineup) => Array.map(grenadeLineup.images, (image) => image.mediaId)),
        );
        assert.deepEqual(images, Option.some([second, first]));
      }

      yield* mutateAs("author", mutators.grenadeLineups.delete({ id: "ordered" }));
    }),
  );

  it.effect("a Grenade Lineup needs an image or a video, and at most 8 images", () =>
    Effect.gen(function* () {
      const noMedia = yield* Effect.flip(
        mutateAs(
          "author",
          mutators.grenadeLineups.create(
            grenadeLineupWithMedia("empty", {
              landingSpot: existingLandingSpot("window"),
              media: {
                imageMediaIds: [],
                videoMediaId: null,
              },
            }),
          ),
        ),
      );
      assert.instanceOf(noMedia, InputValidationError);

      const nine = Array.makeBy(9, () => upload("grenadeLineupImage"));
      const tooManyImages = yield* Effect.flip(
        mutateAs(
          "author",
          mutators.grenadeLineups.create(
            grenadeLineupWithMedia("many", {
              landingSpot: existingLandingSpot("window"),
              media: {
                imageMediaIds: nine,
                videoMediaId: null,
              },
            }),
          ),
        ),
      );
      assert.instanceOf(tooManyImages, InputValidationError);

      const video = upload("grenadeLineupVideo");
      const videoResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("video", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [],
              videoMediaId: video,
            },
          }),
        ),
      );
      assertNone(videoResult);

      const videoAttached = yield* Effect.promise(() => attached(video));
      assert.strictEqual(videoAttached, true);
    }),
  );

  it.effect("its author edits and deletes it, and others need the Permissions to", () =>
    Effect.gen(function* () {
      const rename = (by: string, expectedVersion: number) =>
        rejectionOf(
          by,
          mutators.grenadeLineups.update({
            ...grenadeLineupWithMedia("a", { landingSpot: existingLandingSpot("window") }),
            name: `By ${by}`,
            expectedVersion,
          }),
        );
      const otherRename = yield* rename("other", 1);
      assertSome(
        otherRename,
        Rejection.cases.CannotEditGrenadeLineup.make({ grenadeLineupId: "a" }),
      );

      const authorRename = yield* rename("author", 1);
      assertNone(authorRename);

      const editorRename = yield* rename("editor", 2);
      assertNone(editorRename);

      const grenadeLineup = yield* Effect.promise(() => grenadeLineupById("a"));
      assert.strictEqual(grenadeLineup?.name, "By editor");

      const deleteDenied = yield* rejectionOf("other", mutators.grenadeLineups.delete({ id: "a" }));
      assertSome(
        deleteDenied,
        Rejection.cases.CannotDeleteGrenadeLineup.make({ grenadeLineupId: "a" }),
      );
    }),
  );

  it.effect("saving replaces its images and video, and lets go of the ones it stopped using", () =>
    Effect.gen(function* () {
      const [first, second, third] = [
        upload("grenadeLineupImage"),
        upload("grenadeLineupImage"),
        upload("grenadeLineupImage"),
      ];
      const video = upload("grenadeLineupVideo");
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("media", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [first, second],
              videoMediaId: video,
            },
          }),
        ),
      );
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.update({
          ...grenadeLineupWithMedia("media", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [third, second],
              videoMediaId: null,
            },
          }),
          expectedVersion: 1,
        }),
      );
      const savedGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("media"));
      assert.deepEqual(
        Array.map(savedGrenadeLineup?.images ?? [], (image) => image.mediaId),
        [third, second],
      );

      const firstAttached = yield* Effect.promise(() => attached(first));
      assert.strictEqual(firstAttached, false);

      const videoAttached = yield* Effect.promise(() => attached(video));
      assert.strictEqual(videoAttached, false);

      const thirdAttached = yield* Effect.promise(() => attached(third));
      assert.strictEqual(thirdAttached, true);

      yield* mutateAs("author", mutators.grenadeLineups.delete({ id: "media" }));
      const secondAfterDeletion = yield* Effect.promise(() => attached(second));
      assert.strictEqual(secondAfterDeletion, false);

      const thirdAfterDeletion = yield* Effect.promise(() => attached(third));
      assert.strictEqual(thirdAfterDeletion, false);

      const remainingImages = yield* Effect.promise(() =>
        zql.run(builder.grenadeLineupImage.where("grenadeLineupId", "media")),
      );
      assert.deepEqual(remainingImages, []);
    }),
  );

  it.effect("saving over someone else's change is refused and keeps that change's images", () =>
    Effect.gen(function* () {
      const original = grenadeLineupWithMedia("contested", {
        landingSpot: existingLandingSpot("window"),
      });
      const nextImage = upload("grenadeLineupImage");
      yield* mutateAs("author", mutators.grenadeLineups.create(original));
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.update({
          ...original,
          media: { imageMediaIds: [nextImage], videoMediaId: null },
          expectedVersion: 1,
        }),
      );

      const staleUpdate = yield* rejectionOf(
        "editor",
        mutators.grenadeLineups.update({ ...original, name: "Overwritten", expectedVersion: 1 }),
      );
      assertSome(
        staleUpdate,
        Rejection.cases.StaleGrenadeLineup.make({ grenadeLineupId: "contested" }),
      );

      const saved = yield* Effect.promise(() => grenadeLineupById("contested"));
      assert.strictEqual(saved?.name, original.name);
      assert.deepEqual(
        Array.map(saved?.images ?? [], (image) => image.mediaId),
        [nextImage],
      );

      yield* mutateAs("author", mutators.grenadeLineups.delete({ id: "contested" }));
    }),
  );

  it.effect("an image of one Grenade Lineup can't be taken by another", () =>
    Effect.gen(function* () {
      const image = upload("grenadeLineupImage");
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("first", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [image],
              videoMediaId: null,
            },
          }),
        ),
      );
      const reusedImage = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("second", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [image],
              videoMediaId: null,
            },
          }),
        ),
      );
      assertSome(
        reusedImage,
        Rejection.cases.UploadAlreadyAttached.make({
          mediaId: image,
          expected: "grenadeLineupImage",
        }),
      );

      const video = upload("grenadeLineupVideo");
      const wrongMediaKind = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("video-as-image", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [video],
              videoMediaId: null,
            },
          }),
        ),
      );
      assertSome(
        wrongMediaKind,
        Rejection.cases.WrongUploadKind.make({
          mediaId: video,
          expected: "grenadeLineupImage",
          actual: "grenadeLineupVideo",
        }),
      );
    }),
  );

  it.effect("throws from any Radar of the Landing Spot's Map, but not from another Map", () =>
    Effect.gen(function* () {
      const roofResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupWithMedia("from-roof", { landingSpot: existingLandingSpot("window") }),
          throwPosition: { radarId: "mirage-roof", x: 0.1, y: 0.9 },
        }),
      );
      assertNone(roofResult);

      const roofGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("from-roof"));
      assert.strictEqual(roofGrenadeLineup?.throwRadarId, "mirage-roof");

      const crossMap = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupWithMedia("from-inferno", { landingSpot: newLandingSpot("banana") }),
          throwPosition: { radarId: "inferno-main", x: 0.1, y: 0.9 },
        }),
      );
      assertSome(
        crossMap,
        Rejection.cases.ThrowOnAnotherMap.make({
          landingSpotId: "banana",
          throwRadarId: "inferno-main",
        }),
      );

      const banana = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "banana").one()),
      );
      assert.isUndefined(banana);
    }),
  );

  it.effect(
    "needs a Landing Spot and Radars that exist, and a new Landing Spot needs a new ID",
    () =>
      Effect.gen(function* () {
        const args = grenadeLineupWithMedia("misplaced", {
          landingSpot: existingLandingSpot("window"),
        });
        const missingLandingSpot = yield* rejectionOf(
          "author",
          mutators.grenadeLineups.create({ ...args, landingSpot: existingLandingSpot("nowhere") }),
        );
        assertSome(
          missingLandingSpot,
          Rejection.cases.MissingLandingSpot.make({ landingSpotId: "nowhere" }),
        );

        const duplicateLandingSpot = yield* rejectionOf(
          "author",
          mutators.grenadeLineups.create({ ...args, landingSpot: newLandingSpot("window") }),
        );
        assertSome(
          duplicateLandingSpot,
          Rejection.cases.DuplicateLandingSpot.make({ landingSpotId: "window" }),
        );

        const missingRadar = yield* rejectionOf(
          "author",
          mutators.grenadeLineups.create({
            ...args,
            landingSpot: newLandingSpot("unplaced", { radarId: "nowhere" }),
          }),
        );
        assertSome(missingRadar, Rejection.cases.MissingRadar.make({ radarId: "nowhere" }));

        const missingThrowRadar = yield* rejectionOf(
          "author",
          mutators.grenadeLineups.create({
            ...args,
            throwPosition: { radarId: "nowhere", x: 0.1, y: 0.9 },
          }),
        );
        assertSome(
          missingThrowRadar,
          Rejection.cases.MissingThrowRadar.make({ throwRadarId: "nowhere" }),
        );
      }),
  );

  it.effect("describes the movement in the Member's own words with Other only", () =>
    Effect.gen(function* () {
      const other = {
        ...grenadeLineupWithMedia("crouch-jump", { landingSpot: existingLandingSpot("window") }),
        movement: "other" as const,
      };
      const describedResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({ ...other, otherMovement: "Crouch-jumping" }),
      );
      assertNone(describedResult);

      const crouchingGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("crouch-jump"));
      assert.strictEqual(crouchingGrenadeLineup?.otherMovement, "Crouch-jumping");

      const missingDescription = yield* Effect.flip(
        mutateAs(
          "author",
          mutators.grenadeLineups.create({ ...other, id: "undescribed", otherMovement: null }),
        ),
      );
      assert.instanceOf(missingDescription, InputValidationError);
      assert.include(missingDescription.message, missingOtherMovementMessage);

      const extraDescription = yield* Effect.flip(
        mutateAs(
          "author",
          mutators.grenadeLineups.create({
            ...grenadeLineupWithMedia("standing", { landingSpot: existingLandingSpot("window") }),
            otherMovement: "Crouch-jumping",
          }),
        ),
      );
      assert.instanceOf(extraDescription, InputValidationError);
      assert.include(extraDescription.message, extraOtherMovementMessage);
    }),
  );

  it.effect("a Landing Spot goes with its last Grenade Lineup", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("lonely", { landingSpot: newLandingSpot("jungle") }),
        ),
      );
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.update({
          ...grenadeLineupWithMedia("lonely", { landingSpot: newLandingSpot("connector") }),
          expectedVersion: 1,
        }),
      );
      const jungle = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "jungle").one()),
      );
      assert.isUndefined(jungle);

      yield* mutateAs("author", mutators.grenadeLineups.delete({ id: "lonely" }));
      const connector = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "connector").one()),
      );
      assert.isUndefined(connector);

      const windowLandingSpot = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "window").one()),
      );
      assert.isDefined(windowLandingSpot);
    }),
  );

  it.effect(
    "a Radar with Grenade Lineups can't be removed, and deleting its Map deletes them",
    () =>
      Effect.gen(function* () {
        const hiddenUse = yield* mapUpdateRejectionOf("mapper", {
          id: "mirage",
          expectedVersion: 1,
          radars: [{ id: "mirage-other", name: "Other", imageMediaId: upload("radar") }],
        });
        assertSome(
          hiddenUse,
          Rejection.cases.RadarInUse.make({
            mapId: "mirage",
            radarId: "mirage-main",
            name: "Main",
          }),
        );

        const mainRadarInUse = yield* mapUpdateRejectionOf("owner", {
          id: "mirage",
          expectedVersion: 1,
          radars: [{ id: "mirage-other", name: "Other", imageMediaId: upload("radar") }],
        });
        assertSome(
          mainRadarInUse,
          Rejection.cases.RadarInUse.make({
            mapId: "mirage",
            radarId: "mirage-main",
            name: "Main",
            use: RadarUse.cases.LandingSpot.make({}),
          }),
        );

        const roofRadarInUse = yield* mapUpdateRejectionOf("owner", {
          id: "mirage",
          expectedVersion: 1,
          radars: [{ id: "mirage-main", name: "Main", imageMediaId: upload("radar") }],
        });
        assertSome(
          roofRadarInUse,
          Rejection.cases.RadarInUse.make({
            mapId: "mirage",
            radarId: "mirage-roof",
            name: "Roof",
            use: RadarUse.cases.ThrowPosition.make({}),
          }),
        );

        const protectedGrenadeLineups = yield* rejectionOf(
          "mapper",
          mutators.maps.delete({ id: "mirage" }),
        );
        assertSome(
          protectedGrenadeLineups,
          Rejection.cases.MapHasProtectedGrenadeLineups.make({ mapId: "mirage", name: "Mirage" }),
        );

        const storedGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("b"));
        const image = storedGrenadeLineup!.images[0]!.mediaId;
        yield* mutateAs("owner", mutators.maps.delete({ id: "mirage" }));
        const remainingLandingSpots = yield* Effect.promise(() => zql.run(builder.landingSpot));
        assert.deepEqual(remainingLandingSpots, []);

        const remainingGrenadeLineups = yield* Effect.promise(() => zql.run(builder.grenadeLineup));
        assert.deepEqual(remainingGrenadeLineups, []);

        const imageAttached = yield* Effect.promise(() => attached(image));
        assert.strictEqual(imageAttached, false);
      }),
  );
});

describe("a Grenade Lineup thrown from another Radar than its Landing Spot's", () => {
  beforeAll(() =>
    Effect.gen(function* () {
      yield* mutateAs(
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
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupWithMedia("vent", {
            landingSpot: newLandingSpot("ramp", { radarId: "nuke-lower" }),
          }),
          throwPosition: { radarId: "nuke-upper", x: 0.4, y: 0.6 },
        }),
      );
    }),
  );

  it.effect("can't be moved to another Map, which would break its Tactics' links", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "owner",
        mutators.maps.create({
          id: "train",
          name: "Train",
          logoMediaId: upload("mapLogo"),
          radars: [{ id: "train-main", name: "Main", imageMediaId: upload("radar") }],
        }),
      );

      const moved = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.update({
          ...grenadeLineupWithMedia("vent", {
            landingSpot: newLandingSpot("yard", { radarId: "train-main" }),
          }),
          expectedVersion: 1,
        }),
      );
      assertSome(
        moved,
        Rejection.cases.GrenadeLineupOnAnotherMap.make({ grenadeLineupId: "vent" }),
      );

      yield* mutateAs("owner", mutators.maps.delete({ id: "train" }));
    }),
  );

  it.effect("is deleted with its Map, before the Radar it's thrown from", () =>
    Effect.gen(function* () {
      const deleteResult = yield* rejectionOf("owner", mutators.maps.delete({ id: "nuke" }));
      assertNone(deleteResult);

      const deletedGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("vent"));
      assert.isUndefined(deletedGrenadeLineup);

      const ramp = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "ramp").one()),
      );
      assert.isUndefined(ramp);

      const remainingRadars = yield* Effect.promise(() =>
        zql.run(builder.radar.where("mapId", "nuke")),
      );
      assert.deepEqual(remainingRadars, []);
    }),
  );
});

it.effect(
  "Map deletion checks every creator and rolls back all content and media with the Zero transaction",
  () =>
    Effect.gen(function* () {
      yield* mutateAs("owner", mutators.members.addRole({ userId: "mapper", roleId: "authors" }));
      const logo = upload("mapLogo");
      const radar = upload("radar");
      yield* mutateAs(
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
      yield* mutateAs(
        "mapper",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("own", {
            landingSpot: newLandingSpot("stairs", { radarId: "vertigo-main" }),
            media: {
              imageMediaIds: images,
              videoMediaId: video,
            },
          }),
        ),
      );
      yield* mutateAs(
        "other",
        mutators.grenadeLineups.create({
          ...grenadeLineupWithMedia("another", { landingSpot: existingLandingSpot("stairs") }),
          throwPosition: { radarId: "vertigo-main", x: 0.1, y: 0.9 },
        }),
      );
      const request = mutators.maps.delete({ id: "vertigo" });
      const otherCreator = yield* rejectionOf("mapper", request);
      assertSome(
        otherCreator,
        Rejection.cases.MapHasProtectedGrenadeLineups.make({ mapId: "vertigo", name: "Vertigo" }),
      );
      yield* Effect.promise(() =>
        client.query(`update grenade_lineup set created_by_id = null where id = 'another'`),
      );
      const unknownCreator = yield* rejectionOf("mapper", request);
      assertSome(
        unknownCreator,
        Rejection.cases.MapHasProtectedGrenadeLineups.make({ mapId: "vertigo", name: "Vertigo" }),
      );

      yield* mutateAs("owner", mutators.grenadeLineups.delete({ id: "another" }));

      const aborted = yield* Effect.flip(
        runTransaction("mapper", {
          request,
          afterMutation: async (tx) => {
            assert.isUndefined(await tx.run(builder.map.where("id", "vertigo").one()));
            throw new TransactionAborted();
          },
        }),
      );
      deepStrictEqual(aborted, new TransactionAborted());
      const restoredGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("own"));
      assert.strictEqual(restoredGrenadeLineup?.images.length, 2);

      const media = [logo, radar, ...images, video];
      for (const id of media) {
        const restoredAttachment = yield* Effect.promise(() => attached(id));
        assert.strictEqual(restoredAttachment, true);
      }

      yield* mutateAs("mapper", request);
      yield* mutateAs("mapper", request);
      const deletedGrenadeLineup = yield* Effect.promise(() => grenadeLineupById("own"));
      assert.isUndefined(deletedGrenadeLineup);
      for (const id of media) {
        const deletedAttachment = yield* Effect.promise(() => attached(id));
        assert.strictEqual(deletedAttachment, false);
      }
      const otherMap = yield* Effect.promise(() =>
        zql.run(builder.map.where("id", "inferno").one()),
      );
      assert.isDefined(otherMap);

      const otherLogoAttached = yield* Effect.promise(() => attached(otherMap.logoMediaId));
      assert.strictEqual(otherLogoAttached, true);
    }),
);

describe("viewing Grenade Lineups", () => {
  it.effect("needs View Grenade Lineups, which adding, editing or deleting them implies", () =>
    Effect.gen(function* () {
      const serverQueryAs = Effect.fnUntraced(function* (id: string) {
        const userId = UserId.make(id);
        const access = yield* loadAccess(zql, userId);
        const ctx = { location: "server", userId, access } as const;

        return yield* Effect.promise(() =>
          zql.run(queries.grenadeLineups.byId.fn({ args: { id: "visible" }, ctx })),
        );
      });
      yield* mutateAs(
        "owner",
        mutators.maps.create({
          id: "nuke",
          name: "Nuke",
          logoMediaId: upload("mapLogo"),
          radars: [{ id: "nuke-upper", name: "Upper", imageMediaId: upload("radar") }],
        }),
      );
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupWithMedia("visible", {
            landingSpot: newLandingSpot("outside", { radarId: "nuke-upper" }),
          }),
        ),
      );
      const serverLandingSpotsAs = Effect.fnUntraced(function* (id: string, allowed: boolean) {
        const userId = UserId.make(id);
        const access = yield* loadAccess(zql, userId);
        const ctx = { location: "server", userId, access } as const;
        const counts = yield* Effect.promise(() =>
          zql.run(queries.grenadeLineups.countsByThrowRadar.fn({ args: undefined, ctx })),
        );
        const onMap = yield* Effect.promise(() =>
          zql.run(queries.grenadeLineups.landingSpotsOfMap.fn({ args: { mapId: "nuke" }, ctx })),
        );
        if (allowed) {
          assert.deepInclude(counts, { throwRadarId: "nuke-upper", count: 1 });
          assert.strictEqual(onMap[0]?.grenadeLineups[0]?.id, "visible");
        } else {
          assert.deepEqual(counts, []);
          assert.deepEqual(onMap, []);
        }

        return onMap;
      });
      const hiddenGrenadeLineup = yield* serverQueryAs("player");
      assert.isUndefined(hiddenGrenadeLineup);

      const hiddenLandingSpots = yield* serverLandingSpotsAs("player", false);
      assert.deepEqual(hiddenLandingSpots, []);
      for (const userId of ["viewer", "author", "editor", "owner"]) {
        const visibleGrenadeLineup = yield* serverQueryAs(userId);
        assert.strictEqual(visibleGrenadeLineup?.name, "Grenade Lineup visible");

        const visibleLandingSpots = yield* serverLandingSpotsAs(userId, true);
        assert.include(
          Array.map(visibleLandingSpots, (landingSpot) => landingSpot.id),
          "outside",
        );
      }
      const grant = { userId: "viewer", roleId: "viewers" };
      yield* mutateAs("owner", mutators.members.removeRole(grant));
      try {
        const revokedGrenadeLineup = yield* serverQueryAs("viewer");
        assert.isUndefined(revokedGrenadeLineup);

        const revokedLandingSpots = yield* serverLandingSpotsAs("viewer", false);
        assert.deepEqual(revokedLandingSpots, []);
      } finally {
        yield* mutateAs("owner", mutators.members.addRole(grant));
      }
    }),
  );
});

describe("a Member Profile", () => {
  const serverContextOf = Effect.fnUntraced(function* (id: string) {
    const userId = UserId.make(id);
    const access = yield* loadAccess(zql, userId);

    return { location: "server", userId, access } as const;
  });

  beforeAll(() =>
    Effect.gen(function* () {
      for (const map of ["ancient", "anubis"]) {
        yield* mutateAs(
          "owner",
          mutators.maps.create({
            id: map,
            name: map,
            logoMediaId: upload("mapLogo"),
            radars: [{ id: `${map}-main`, name: "Main", imageMediaId: upload("radar") }],
          }),
        );
      }
    }),
  );

  it.effect(
    "lists the Grenade Lineups its Member added, newest first, to those who can view them",
    () =>
      Effect.gen(function* () {
        yield* mutateAs(
          "other",
          mutators.grenadeLineups.create(
            grenadeLineupWithMedia("by-other-old", {
              landingSpot: newLandingSpot("temple", { radarId: "ancient-main" }),
            }),
          ),
        );
        yield* TestClock.adjust("1 second");
        yield* mutateAs(
          "other",
          mutators.grenadeLineups.create(
            grenadeLineupWithMedia("by-other-new", {
              landingSpot: newLandingSpot("canal", { radarId: "anubis-main" }),
            }),
          ),
        );
        const byOtherAs = Effect.fnUntraced(function* (viewer: string) {
          const ctx = yield* serverContextOf(viewer);

          return yield* Effect.promise(() =>
            zql.run(
              queries.grenadeLineups.list.fn({
                args: { memberId: "other" },
                ctx,
              }),
            ),
          );
        });

        const listed = yield* byOtherAs("viewer");
        const added = Array.filter(listed, (grenadeLineup) =>
          grenadeLineup.id.startsWith("by-other"),
        );
        assert.deepEqual(
          Array.map(added, (grenadeLineup) => grenadeLineup.id),
          ["by-other-new", "by-other-old"],
        );
        assert.strictEqual(
          Array.every(listed, (grenadeLineup) => grenadeLineup.createdById === "other"),
          true,
        );
        assert.strictEqual(added[0]?.landingSpot?.radar?.map?.name, "anubis");
        assert.strictEqual(added[0]?.images.length, 1);

        const grenadeLineups = yield* byOtherAs("player");
        assert.deepEqual(grenadeLineups, []);
      }),
  );

  it.effect("shows a Member to those who can view Members, and to that Member", () =>
    Effect.gen(function* () {
      const memberAs = Effect.fnUntraced(function* (viewer: string) {
        const ctx = yield* serverContextOf(viewer);

        return yield* Effect.promise(() =>
          zql.run(queries.members.byId.fn({ args: { id: "author" }, ctx })),
        );
      });
      const member = yield* memberAs("author");
      assert.strictEqual(member?.name, "Author");

      const asOwner = yield* memberAs("owner");
      assert.strictEqual(asOwner?.name, "Author");

      const asPlayer = yield* memberAs("player");
      assert.isUndefined(asPlayer);
    }),
  );
});
