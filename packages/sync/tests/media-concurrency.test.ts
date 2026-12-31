import { assert, it } from "@effect/vitest";
import { assertNone, deepStrictEqual } from "@effect/vitest/utils";
import { Array, Effect, Option } from "effect";
import { beforeEach } from "vite-plus/test";

import { LandingSpotId, LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";
import { postgresForSuite } from "@cs-grenade/db/testing";

import { mutators } from "../src/mutators.ts";
import { Rejection } from "../src/rejection.ts";
import { concurrentMutations } from "./concurrent-mutations.ts";
import { grenadeLineupArgs } from "./grenade-lineup-args.ts";

const database = postgresForSuite();
const { rejectionOf, rejectionDuring } = concurrentMutations(database);

const firstVideo = "00000000-0000-4000-8000-000000000001";
const secondVideo = "00000000-0000-4000-8000-000000000002";
const image = "00000000-0000-4000-8000-000000000003";

beforeEach(async () => {
  await database().$client.query(`
    truncate "user", role, map, media cascade;
    insert into "user" (id, name, email) values ('owner', 'Owner', 'owner@test');
    insert into instance (id, owner_id) values ('instance', 'owner');
    insert into media (id, kind, uploaded_by_id, attached_at) values
      ('logo', 'mapLogo', 'owner', now()), ('radar', 'radar', 'owner', now()),
      ('${firstVideo}', 'grenadeLineupVideo', 'owner', null),
      ('${secondVideo}', 'grenadeLineupVideo', 'owner', null),
      ('${image}', 'grenadeLineupImage', 'owner', null);
    insert into map (id, name, logo_media_id) values ('mirage', 'Mirage', 'logo');
    insert into radar (id, map_id, name, image_media_id, sort_order)
      values ('main', 'mirage', 'Main', 'radar', 0);
    insert into landing_spot (id, radar_id, name, x, y)
      values ('window', 'main', 'Window', 0.5, 0.5)`);
});

const windowLandingSpot = LandingSpotChoice.cases.Existing.make({
  id: LandingSpotId.make("window"),
});

const createWithVideo = ({
  id,
  videoMediaId,
}: {
  readonly id: string;
  readonly videoMediaId: string;
}) => ({
  userId: "owner",
  request: mutators.grenadeLineups.create(
    grenadeLineupArgs(id, {
      landingSpot: windowLandingSpot,
      throwRadarId: "main",
      media: { imageMediaIds: [], videoMediaId },
    }),
  ),
});

const attachedUploads = async () => {
  const { rows } = await database().$client.query<{ readonly id: string }>(
    "select id from media where attached_at is not null order by id",
  );

  return Array.map(rows, ({ id }) => id);
};

it.effect("two Grenade Lineups saved at the same time can't share one video", () =>
  Effect.gen(function* () {
    const rejection = yield* rejectionDuring({
      ongoing: createWithVideo({ id: "first", videoMediaId: firstVideo }),
      next: createWithVideo({ id: "second", videoMediaId: firstVideo }),
    });

    deepStrictEqual(
      rejection,
      Option.some(
        Rejection.cases.UploadAlreadyAttached.make({
          mediaId: firstVideo,
          expected: "grenadeLineupVideo",
        }),
      ),
    );
  }),
);

const replaceVideoAndAddImage = {
  userId: "owner",
  request: mutators.grenadeLineups.update({
    ...grenadeLineupArgs("smoke", {
      landingSpot: windowLandingSpot,
      throwRadarId: "main",
      media: { imageMediaIds: [image], videoMediaId: secondVideo },
    }),
    expectedVersion: 1,
  }),
};

it.effect("deleting a Grenade Lineup releases the files that a simultaneous save just added", () =>
  Effect.gen(function* () {
    yield* rejectionOf(createWithVideo({ id: "smoke", videoMediaId: firstVideo }));

    const rejection = yield* rejectionDuring({
      ongoing: replaceVideoAndAddImage,
      next: { userId: "owner", request: mutators.grenadeLineups.delete({ id: "smoke" }) },
    });

    assertNone(rejection);

    const ids = yield* Effect.promise(attachedUploads);
    assert.deepEqual(ids, ["logo", "radar"]);
  }),
);

it.effect("deleting a Map releases the files that a simultaneous save just added", () =>
  Effect.gen(function* () {
    yield* rejectionOf(createWithVideo({ id: "smoke", videoMediaId: firstVideo }));

    const rejection = yield* rejectionDuring({
      ongoing: replaceVideoAndAddImage,
      next: { userId: "owner", request: mutators.maps.delete({ id: "mirage" }) },
    });

    assertNone(rejection);

    const ids = yield* Effect.promise(attachedUploads);
    assert.deepEqual(ids, []);
  }),
);
