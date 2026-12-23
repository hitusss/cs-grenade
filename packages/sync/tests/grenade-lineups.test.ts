import type { Permission } from "@cs-grenade/contracts/access";

import { assert, it, afterAll, beforeAll, describe } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array, Effect, Option, pipe } from "effect";
import { TestClock } from "effect/testing";

import { UserId } from "@cs-grenade/contracts/auth";
import { Drawing } from "@cs-grenade/contracts/drawing";
import { LandingSpotId, LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";

import { loadAccess } from "../src/access/load.ts";
import { RadarUse } from "../src/maps/rejections.ts";
import { mutators } from "../src/mutators.ts";
import { queries } from "../src/queries.ts";
import { Rejection } from "../src/rejection.ts";
import { zql as builder } from "../src/schema.ts";
import { TacticLineupConflict } from "../src/tactics/rejections.ts";
import { TransactionAborted, makeZero } from "./zero.ts";

const { client, zql, runTransaction, mutateAs, rejectionOf, upload, attached } = makeZero();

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

const grenadeLineupArgs = (
  id: string,
  {
    landingSpot,
    media = { imageMediaIds: [upload("grenadeLineupImage")], videoMediaId: null },
  }: {
    readonly landingSpot: LandingSpotChoice;
    readonly media?: {
      readonly imageMediaIds: ReadonlyArray<string>;
      readonly videoMediaId: string | null;
    };
  },
) => ({
  id,
  landingSpot,
  name: `Grenade Lineup ${id}`,
  grenade: "smoke" as const,
  side: "t" as const,
  throwPosition: {
    radarId: LandingSpotChoice.guards.New(landingSpot) ? landingSpot.radarId : "mirage-main",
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
      yield* mutateAs("owner", mutators.roles.update({ id, permissions }));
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

it.effect("Tactics persist drawings only for their Map and respect permissions", () =>
  Effect.gen(function* () {
    const drawing = Drawing.cases.Text.make({
      radarId: RadarId.make("mirage-main"),
      color: "#ffffff",
      at: { x: 0.25, y: 0.5 },
      text: "Wait",
      fontSize: 48,
    });
    const args = {
      id: "round",
      mapId: "mirage",
      name: "First round",
      side: "ct" as const,
      grenadeLineupIds: ["pinned"],
      description: "**Wait**",
      drawings: [drawing],
    };
    const createDenied = yield* rejectionOf("viewer", mutators.tactics.create(args));
    deepStrictEqual(createDenied, Rejection.cases.CannotCreateTactic.make({ tacticId: "round" }));

    const missingLineup = yield* rejectionOf("owner", mutators.tactics.create(args));
    deepStrictEqual(
      missingLineup,
      Rejection.cases.InvalidTacticLineups.make({
        mapId: "mirage",
        tacticId: "round",
        conflict: TacticLineupConflict.cases.UnavailableOnMap.make({ grenadeLineupId: "pinned" }),
      }),
    );
    const repeated = yield* rejectionOf(
      "owner",
      mutators.tactics.create({ ...args, grenadeLineupIds: ["pinned", "pinned"] }),
    );
    deepStrictEqual(
      repeated,
      Rejection.cases.InvalidTacticLineups.make({
        mapId: "mirage",
        tacticId: "round",
        conflict: TacticLineupConflict.cases.Repeated.make({ grenadeLineupId: "pinned" }),
      }),
    );

    yield* mutateAs(
      "owner",
      mutators.grenadeLineups.create(
        grenadeLineupArgs("pinned", { landingSpot: newLandingSpot("pinned-landing") }),
      ),
    );
    yield* mutateAs("owner", mutators.tactics.create(args));
    const details = () =>
      zql.run(
        queries.tactics.byId.fn({
          args: { id: args.id },
          ctx: { location: "client", userID: "owner" },
        }),
      );
    const tactic = yield* Effect.promise(() => details());
    assert.strictEqual(tactic?.createdById, "owner");
    assert.deepEqual(
      Array.map(tactic?.links ?? [], (link) => link.grenadeLineupId),
      ["pinned"],
    );

    const invalidRadar = yield* rejectionOf(
      "owner",
      mutators.tactics.update({
        ...args,
        expectedVersion: 1,
        drawings: [{ ...drawing, radarId: "inferno-main" }],
      }),
    );
    deepStrictEqual(
      invalidRadar,
      Rejection.cases.DrawingOutsideMap.make({
        mapId: "mirage",
        tacticId: "round",
        radarId: "inferno-main",
      }),
    );

    yield* mutateAs(
      "owner",
      mutators.tactics.update({
        ...args,
        expectedVersion: 1,
        name: "Revised",
        grenadeLineupIds: [],
      }),
    );
    const updatedTactic = yield* Effect.promise(() => details());
    assert.deepInclude(updatedTactic, { links: [] });

    const staleUpdate = yield* rejectionOf(
      "owner",
      mutators.tactics.update({ ...args, expectedVersion: 1, name: "Overwritten" }),
    );
    deepStrictEqual(staleUpdate, Rejection.cases.StaleTactic.make({ tacticId: "round" }));

    yield* mutateAs("owner", mutators.grenadeLineups.delete({ id: "pinned" }));
    const protectedTactics = yield* rejectionOf("mapper", mutators.maps.delete({ id: "mirage" }));
    deepStrictEqual(
      protectedTactics,
      Rejection.cases.MapHasProtectedTactics.make({ mapId: "mirage", name: "Mirage" }),
    );

    const read = (memberId = "owner") =>
      zql.run(
        queries.tactics.list.fn({
          args: { memberId },
          ctx: { location: "client", userID: "owner" },
        }),
      );
    const revised = yield* Effect.promise(() => read());
    assert.lengthOf(revised, 1);
    assert.deepInclude(revised[0], { side: "ct", drawings: [drawing], name: "Revised" });
    assert.strictEqual(revised[0]?.map?.name, "Mirage");

    const tactics = yield* Effect.promise(() => read("viewer"));
    assert.deepEqual(tactics, []);

    const deleteDenied = yield* rejectionOf("viewer", mutators.tactics.delete({ id: args.id }));
    deepStrictEqual(deleteDenied, Rejection.cases.CannotDeleteTactic.make({ tacticId: "round" }));

    yield* mutateAs("owner", mutators.tactics.delete({ id: args.id }));
    const afterDeletion = yield* Effect.promise(() => read());
    assert.deepEqual(afterDeletion, []);
  }),
);

describe("Grenade Lineups", () => {
  it.effect("only Members who can add Grenade Lineups add them", () =>
    Effect.gen(function* () {
      const playerDenied = yield* rejectionOf(
        "player",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("a", { landingSpot: newLandingSpot("window") }),
        ),
      );
      deepStrictEqual(
        playerDenied,
        Rejection.cases.CannotCreateGrenadeLineup.make({ grenadeLineupId: "a" }),
      );

      const authorResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("a", { landingSpot: newLandingSpot("window") }),
        ),
      );
      assert.isUndefined(authorResult);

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
          grenadeLineupArgs("b", { landingSpot: existingLandingSpot("window") }),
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

  it.effect("Map counts include only the Throw Position Radar and count", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("inferno-a", {
            landingSpot: newLandingSpot("banana", { radarId: "inferno-main" }),
          }),
        ),
      );
      const counts = yield* Effect.promise(() =>
        zql.run(
          queries.grenadeLineups.countsByThrowRadar.fn({
            args: undefined,
            ctx: { location: "client", userID: "owner" },
          }),
        ),
      );
      assert.deepEqual(counts, [
        { throwRadarId: "inferno-main", count: 1 },
        { throwRadarId: "mirage-main", count: 2 },
      ]);

      yield* mutateAs("author", mutators.grenadeLineups.delete({ id: "inferno-a" }));
    }),
  );

  it.effect("Landing Spots come with their Grenade Lineups' images, in order", () =>
    Effect.gen(function* () {
      const [first, second] = [upload("grenadeLineupImage"), upload("grenadeLineupImage")];
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("ordered", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [second, first],
              videoMediaId: null,
            },
          }),
        ),
      );
      const spots = yield* Effect.promise(() => landingSpotsOfMirage());
      const listed = yield* Effect.promise(() =>
        zql.run(
          queries.grenadeLineups.list.fn({
            args: {},
            ctx: { location: "client", userID: "owner" },
          }),
        ),
      );
      const onMap = Array.flatMap(spots, (landingSpot) => landingSpot.grenadeLineups);
      for (const grenadeLineups of [onMap, listed]) {
        const images = pipe(
          grenadeLineups,
          Array.findFirst((lineup) => lineup.id === "ordered"),
          Option.map((lineup) => Array.map(lineup.images, (image) => image.mediaId)),
        );
        assert.deepEqual(images, Option.some([second, first]));
      }

      yield* mutateAs("author", mutators.grenadeLineups.delete({ id: "ordered" }));
    }),
  );

  it.effect("a Grenade Lineup needs an image or a video, and at most 8 images", () =>
    Effect.gen(function* () {
      const noMedia = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("empty", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [],
              videoMediaId: null,
            },
          }),
        ),
      );
      assert.isDefined(noMedia);

      const nine = Array.makeBy(9, () => upload("grenadeLineupImage"));
      const tooManyImages = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("many", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: nine,
              videoMediaId: null,
            },
          }),
        ),
      );
      assert.isDefined(tooManyImages);

      const video = upload("grenadeLineupVideo");
      const videoResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("video", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [],
              videoMediaId: video,
            },
          }),
        ),
      );
      assert.isUndefined(videoResult);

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
            ...grenadeLineupArgs("a", { landingSpot: existingLandingSpot("window") }),
            name: `By ${by}`,
            expectedVersion,
          }),
        );
      const otherRename = yield* rename("other", 1);
      deepStrictEqual(
        otherRename,
        Rejection.cases.CannotEditGrenadeLineup.make({ grenadeLineupId: "a" }),
      );

      const authorRename = yield* rename("author", 1);
      assert.isUndefined(authorRename);

      const editorRename = yield* rename("editor", 2);
      assert.isUndefined(editorRename);

      const lineup = yield* Effect.promise(() => grenadeLineupById("a"));
      assert.strictEqual(lineup?.name, "By editor");

      const deleteDenied = yield* rejectionOf("other", mutators.grenadeLineups.delete({ id: "a" }));
      deepStrictEqual(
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
          grenadeLineupArgs("media", {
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
          ...grenadeLineupArgs("media", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [third, second],
              videoMediaId: null,
            },
          }),
          expectedVersion: 1,
        }),
      );
      const savedLineup = yield* Effect.promise(() => grenadeLineupById("media"));
      assert.deepEqual(
        Array.map(savedLineup?.images ?? [], (image) => image.mediaId),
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
      const original = grenadeLineupArgs("contested", {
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
      deepStrictEqual(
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
          grenadeLineupArgs("first", {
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
          grenadeLineupArgs("second", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [image],
              videoMediaId: null,
            },
          }),
        ),
      );
      deepStrictEqual(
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
          grenadeLineupArgs("video-as-image", {
            landingSpot: existingLandingSpot("window"),
            media: {
              imageMediaIds: [video],
              videoMediaId: null,
            },
          }),
        ),
      );
      deepStrictEqual(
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
          ...grenadeLineupArgs("from-roof", { landingSpot: existingLandingSpot("window") }),
          throwPosition: { radarId: "mirage-roof", x: 0.1, y: 0.9 },
        }),
      );
      assert.isUndefined(roofResult);

      const roofLineup = yield* Effect.promise(() => grenadeLineupById("from-roof"));
      assert.strictEqual(roofLineup?.throwRadarId, "mirage-roof");

      const crossMap = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupArgs("from-inferno", { landingSpot: newLandingSpot("banana") }),
          throwPosition: { radarId: "inferno-main", x: 0.1, y: 0.9 },
        }),
      );
      deepStrictEqual(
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

  it.effect("describes the movement in the Member's own words with Other only", () =>
    Effect.gen(function* () {
      const other = {
        ...grenadeLineupArgs("crouch-jump", { landingSpot: existingLandingSpot("window") }),
        movement: "other" as const,
      };
      const describedResult = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({ ...other, otherMovement: "Crouch-jumping" }),
      );
      assert.isUndefined(describedResult);

      const crouchingLineup = yield* Effect.promise(() => grenadeLineupById("crouch-jump"));
      assert.strictEqual(crouchingLineup?.otherMovement, "Crouch-jumping");

      const missingDescription = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({ ...other, id: "undescribed", otherMovement: null }),
      );
      assert.include(missingDescription, "Describe the movement.");

      const extraDescription = yield* rejectionOf(
        "author",
        mutators.grenadeLineups.create({
          ...grenadeLineupArgs("standing", { landingSpot: existingLandingSpot("window") }),
          otherMovement: "Crouch-jumping",
        }),
      );
      assert.include(extraDescription, "Only describe the movement when it's Other.");
    }),
  );

  it.effect("a Landing Spot goes with its last Grenade Lineup", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("lonely", { landingSpot: newLandingSpot("jungle") }),
        ),
      );
      yield* mutateAs(
        "author",
        mutators.grenadeLineups.update({
          ...grenadeLineupArgs("lonely", { landingSpot: newLandingSpot("connector") }),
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

      const windowSpot = yield* Effect.promise(() =>
        zql.run(builder.landingSpot.where("id", "window").one()),
      );
      assert.isDefined(windowSpot);
    }),
  );

  it.effect(
    "a Radar with Grenade Lineups can't be removed, and deleting its Map deletes them",
    () =>
      Effect.gen(function* () {
        const hiddenUse = yield* rejectionOf(
          "mapper",
          mutators.maps.update({
            id: "mirage",
            expectedVersion: 1,
            radars: [{ id: "mirage-other", name: "Other", imageMediaId: upload("radar") }],
          }),
        );
        deepStrictEqual(
          hiddenUse,
          Rejection.cases.RadarInUse.make({
            mapId: "mirage",
            radarId: "mirage-main",
            name: "Main",
          }),
        );

        const mainRadarInUse = yield* rejectionOf(
          "owner",
          mutators.maps.update({
            id: "mirage",
            expectedVersion: 1,
            radars: [{ id: "mirage-other", name: "Other", imageMediaId: upload("radar") }],
          }),
        );
        deepStrictEqual(
          mainRadarInUse,
          Rejection.cases.RadarInUse.make({
            mapId: "mirage",
            radarId: "mirage-main",
            name: "Main",
            use: RadarUse.cases.LandingSpot.make({}),
          }),
        );

        const roofRadarInUse = yield* rejectionOf(
          "owner",
          mutators.maps.update({
            id: "mirage",
            expectedVersion: 1,
            radars: [{ id: "mirage-main", name: "Main", imageMediaId: upload("radar") }],
          }),
        );
        deepStrictEqual(
          roofRadarInUse,
          Rejection.cases.RadarInUse.make({
            mapId: "mirage",
            radarId: "mirage-roof",
            name: "Roof",
            use: RadarUse.cases.ThrowPosition.make({}),
          }),
        );

        const protectedLineups = yield* rejectionOf(
          "mapper",
          mutators.maps.delete({ id: "mirage" }),
        );
        deepStrictEqual(
          protectedLineups,
          Rejection.cases.MapHasProtectedLineups.make({ mapId: "mirage", name: "Mirage" }),
        );

        const storedLineup = yield* Effect.promise(() => grenadeLineupById("b"));
        const image = storedLineup!.images[0]!.mediaId;
        yield* mutateAs("owner", mutators.maps.delete({ id: "mirage" }));
        const remainingSpots = yield* Effect.promise(() => zql.run(builder.landingSpot));
        assert.deepEqual(remainingSpots, []);

        const remainingLineups = yield* Effect.promise(() => zql.run(builder.grenadeLineup));
        assert.deepEqual(remainingLineups, []);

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
          ...grenadeLineupArgs("vent", {
            landingSpot: newLandingSpot("ramp", { radarId: "nuke-lower" }),
          }),
          throwPosition: { radarId: "nuke-upper", x: 0.4, y: 0.6 },
        }),
      );
    }),
  );

  it.effect("keeps the Radar it's thrown from from being removed", () =>
    Effect.gen(function* () {
      const upperRadarInUse = yield* rejectionOf(
        "owner",
        mutators.maps.update({
          id: "nuke",
          expectedVersion: 1,
          radars: [{ id: "nuke-lower", name: "Lower", imageMediaId: upload("radar") }],
        }),
      );
      deepStrictEqual(
        upperRadarInUse,
        Rejection.cases.RadarInUse.make({
          mapId: "nuke",
          radarId: "nuke-upper",
          name: "Upper",
          use: RadarUse.cases.ThrowPosition.make({}),
        }),
      );

      const upperRadar = yield* Effect.promise(() =>
        zql.run(builder.radar.where("id", "nuke-upper").one()),
      );
      assert.isDefined(upperRadar);
    }),
  );

  it.effect("is deleted with its Map, before the Radar it's thrown from", () =>
    Effect.gen(function* () {
      const deleteResult = yield* rejectionOf("owner", mutators.maps.delete({ id: "nuke" }));
      assert.isUndefined(deleteResult);

      const deletedLineup = yield* Effect.promise(() => grenadeLineupById("vent"));
      assert.isUndefined(deletedLineup);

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
          grenadeLineupArgs("own", {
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
          ...grenadeLineupArgs("another", { landingSpot: existingLandingSpot("stairs") }),
          throwPosition: { radarId: "vertigo-main", x: 0.1, y: 0.9 },
        }),
      );
      const request = mutators.maps.delete({ id: "vertigo" });
      const otherCreator = yield* rejectionOf("mapper", request);
      deepStrictEqual(
        otherCreator,
        Rejection.cases.MapHasProtectedLineups.make({ mapId: "vertigo", name: "Vertigo" }),
      );
      yield* Effect.promise(() =>
        client.query(`update grenade_lineup set created_by_id = null where id = 'another'`),
      );
      const unknownCreator = yield* rejectionOf("mapper", request);
      deepStrictEqual(
        unknownCreator,
        Rejection.cases.MapHasProtectedLineups.make({ mapId: "vertigo", name: "Vertigo" }),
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
      const restoredLineup = yield* Effect.promise(() => grenadeLineupById("own"));
      assert.strictEqual(restoredLineup?.images.length, 2);

      const media = [logo, radar, ...images, video];
      for (const id of media) {
        const restoredAttachment = yield* Effect.promise(() => attached(id));
        assert.strictEqual(restoredAttachment, true);
      }

      yield* mutateAs("mapper", request);
      yield* mutateAs("mapper", request);
      const deletedLineup = yield* Effect.promise(() => grenadeLineupById("own"));
      assert.isUndefined(deletedLineup);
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
        const userID = UserId.make(id);
        const access = yield* loadAccess(zql, userID);
        const ctx = { location: "server", userID, access } as const;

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
          grenadeLineupArgs("visible", {
            landingSpot: newLandingSpot("outside", { radarId: "nuke-upper" }),
          }),
        ),
      );
      const serverLandingSpotsAs = Effect.fnUntraced(function* (id: string, allowed: boolean) {
        const userID = UserId.make(id);
        const access = yield* loadAccess(zql, userID);
        const ctx = { location: "server", userID, access } as const;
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
      const hiddenLineup = yield* serverQueryAs("player");
      assert.isUndefined(hiddenLineup);

      const hiddenSpots = yield* serverLandingSpotsAs("player", false);
      assert.deepEqual(hiddenSpots, []);
      for (const userID of ["viewer", "author", "editor", "owner"]) {
        const visibleLineup = yield* serverQueryAs(userID);
        assert.strictEqual(visibleLineup?.name, "Grenade Lineup visible");

        const visibleSpots = yield* serverLandingSpotsAs(userID, true);
        assert.include(
          Array.map(visibleSpots, (landingSpot) => landingSpot.id),
          "outside",
        );
      }
      const grant = { userId: "viewer", roleId: "viewers" };
      yield* mutateAs("owner", mutators.members.removeRole(grant));
      try {
        const revokedLineup = yield* serverQueryAs("viewer");
        assert.isUndefined(revokedLineup);

        const revokedSpots = yield* serverLandingSpotsAs("viewer", false);
        assert.deepEqual(revokedSpots, []);
      } finally {
        yield* mutateAs("owner", mutators.members.addRole(grant));
      }
    }),
  );
});

describe("a Member Profile", () => {
  const serverContextOf = Effect.fnUntraced(function* (id: string) {
    const userID = UserId.make(id);
    const access = yield* loadAccess(zql, userID);

    return { location: "server", userID, access } as const;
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
            grenadeLineupArgs("by-other-old", {
              landingSpot: newLandingSpot("temple", { radarId: "ancient-main" }),
            }),
          ),
        );
        yield* TestClock.adjust("1 second");
        yield* mutateAs(
          "other",
          mutators.grenadeLineups.create(
            grenadeLineupArgs("by-other-new", {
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

        const lineups = yield* byOtherAs("player");
        assert.deepEqual(lineups, []);
      }),
  );

  it.effect("lists every Member's Grenade Lineups when none is chosen", () =>
    Effect.gen(function* () {
      yield* mutateAs(
        "owner",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("by-owner", {
            landingSpot: newLandingSpot("ruins", { radarId: "ancient-main" }),
          }),
        ),
      );
      yield* mutateAs(
        "other",
        mutators.grenadeLineups.create(
          grenadeLineupArgs("by-other", {
            landingSpot: newLandingSpot("bridge", { radarId: "anubis-main" }),
          }),
        ),
      );
      const listedAs = Effect.fnUntraced(function* (viewer: string) {
        const ctx = yield* serverContextOf(viewer);
        const listed = yield* Effect.promise(() =>
          zql.run(queries.grenadeLineups.list.fn({ args: {}, ctx })),
        );

        return Array.map(listed, (grenadeLineup) => grenadeLineup.id);
      });

      const listedAsViewer = yield* listedAs("viewer");
      assert.includeMembers(listedAsViewer, ["by-owner", "by-other"]);

      const listedAsPlayer = yield* listedAs("player");
      assert.deepEqual(listedAsPlayer, []);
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
