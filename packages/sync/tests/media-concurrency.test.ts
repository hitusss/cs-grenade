import { Array, Option } from "effect";
import { beforeEach, expect, test } from "vite-plus/test";

import { LandingSpotId, LandingSpotChoice } from "@cs-grenade/contracts/grenade-lineups";
import { postgresForSuite } from "@cs-grenade/db/testing";

import { mutators } from "../src/mutators.ts";
import { Rejection } from "../src/rejection.ts";
import { concurrentMutations } from "./concurrent-mutations.ts";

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

const grenadeLineup = (
  id: string,
  {
    videoMediaId,
    imageMediaIds = [],
  }: { readonly videoMediaId: string | null; readonly imageMediaIds?: ReadonlyArray<string> },
) => ({
  id,
  landingSpot: LandingSpotChoice.cases.Existing.make({ id: LandingSpotId.make("window") }),
  name: id,
  grenade: "smoke" as const,
  side: "t" as const,
  throwPosition: { radarId: "main", x: 0.1, y: 0.9 },
  mouseButton: "left" as const,
  jumpThrow: false,
  movement: "standing" as const,
  otherMovement: null,
  airTime: null,
  description: null,
  media: { videoMediaId, imageMediaIds },
});

const createWithVideo = ({
  id,
  videoMediaId,
}: {
  readonly id: string;
  readonly videoMediaId: string;
}) => ({
  userID: "owner",
  request: mutators.grenadeLineups.create(grenadeLineup(id, { videoMediaId })),
});

const attachedUploads = async () => {
  const { rows } = await database().$client.query<{ readonly id: string }>(
    "select id from media where attached_at is not null order by id",
  );

  return Array.map(rows, ({ id }) => id);
};

test("two Grenade Lineups saved at the same time can't share one video", async () => {
  const rejection = await rejectionDuring({
    ongoing: createWithVideo({ id: "first", videoMediaId: firstVideo }),
    next: createWithVideo({ id: "second", videoMediaId: firstVideo }),
  });

  expect(rejection).toEqual(
    Option.some(
      Rejection.cases.UploadAlreadyAttached.make({
        mediaId: firstVideo,
        expected: "grenadeLineupVideo",
      }),
    ),
  );
});

const replaceVideoAndAddImage = {
  userID: "owner",
  request: mutators.grenadeLineups.update({
    ...grenadeLineup("smoke", { videoMediaId: secondVideo, imageMediaIds: [image] }),
    expectedVersion: 1,
  }),
};

test("deleting a Grenade Lineup releases the files that a simultaneous save just added", async () => {
  await rejectionOf(createWithVideo({ id: "smoke", videoMediaId: firstVideo }));

  const rejection = await rejectionDuring({
    ongoing: replaceVideoAndAddImage,
    next: { userID: "owner", request: mutators.grenadeLineups.delete({ id: "smoke" }) },
  });

  expect(rejection).toEqual(Option.none());
  expect(await attachedUploads()).toEqual(["logo", "radar"]);
});

test("deleting a Map releases the files that a simultaneous save just added", async () => {
  await rejectionOf(createWithVideo({ id: "smoke", videoMediaId: firstVideo }));

  const rejection = await rejectionDuring({
    ongoing: replaceVideoAndAddImage,
    next: { userID: "owner", request: mutators.maps.delete({ id: "mirage" }) },
  });

  expect(rejection).toEqual(Option.none());
  expect(await attachedUploads()).toEqual([]);
});
