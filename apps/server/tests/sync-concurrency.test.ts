import type { ReadonlyJSONValue } from "@rocicorp/zero";

import { assert, it } from "@effect/vitest";
import { inArray } from "drizzle-orm";
import { Array, Context, Effect, Metric, Schema } from "effect";
import { beforeAll, beforeEach } from "vite-plus/test";

import { UserId } from "@cs-grenade/contracts/auth";
import { LandingSpotChoice, LandingSpotId } from "@cs-grenade/contracts/grenade-lineups";
import { RadarId } from "@cs-grenade/contracts/maps";
import { Database } from "@cs-grenade/db";
import { media } from "@cs-grenade/db/schema/media";
import { postgresForSuite, waitForBlockedTransactions } from "@cs-grenade/db/testing";
import { mutators, Rejection } from "@cs-grenade/sync";

import { metrics } from "@/features/sync/telemetry-names";
import { mutateBatch } from "@/features/sync/zero-adapter";
import { createZeroTables } from "./zero-tables.ts";

const database = postgresForSuite();

const logo = "00000000-0000-4000-8000-000000000001";
const mainImage = "00000000-0000-4000-8000-000000000002";
const roofImage = "00000000-0000-4000-8000-000000000003";
const firstUpload = "00000000-0000-4000-8000-000000000004";
const secondUpload = "00000000-0000-4000-8000-000000000005";
const firstLogo = "00000000-0000-4000-8000-000000000006";
const secondLogo = "00000000-0000-4000-8000-000000000007";
const firstRadarImage = "00000000-0000-4000-8000-000000000008";
const secondRadarImage = "00000000-0000-4000-8000-000000000009";

beforeAll(async () => {
  await database().$client.query(createZeroTables);
});

beforeEach(async () => {
  await database().$client.query(`
    truncate "user", role, map, media, zero_0.clients, zero_0.mutations cascade;
    insert into "user" (id, name, email) values ('owner', 'Owner', 'owner@test');
    insert into instance (id, owner_id) values ('instance', 'owner');
    insert into media (id, kind, uploaded_by_id, attached_at) values
      ('${logo}', 'mapLogo', 'owner', now()),
      ('${mainImage}', 'radar', 'owner', now()),
      ('${roofImage}', 'radar', 'owner', now()),
      ('${firstUpload}', 'grenadeLineupImage', 'owner', null),
      ('${secondUpload}', 'grenadeLineupImage', 'owner', null),
      ('${firstLogo}', 'mapLogo', 'owner', null),
      ('${secondLogo}', 'mapLogo', 'owner', null),
      ('${firstRadarImage}', 'radar', 'owner', null),
      ('${secondRadarImage}', 'radar', 'owner', null);
    insert into map (id, name, logo_media_id) values ('mirage', 'Mirage', '${logo}');
    insert into radar (id, map_id, name, image_media_id, sort_order) values
      ('main', 'mirage', 'Main', '${mainImage}', 1), ('roof', 'mirage', 'Roof', '${roofImage}', 0);
    insert into landing_spot (id, radar_id, name, x, y) values
      ('window', 'main', 'Window', 0.5, 0.5), ('door', 'main', 'Door', 0.2, 0.2);
    insert into grenade_lineup
      (id, landing_spot_id, name, grenade, side, throw_radar_id, throw_x, throw_y, mouse_button, jump_throw, movement)
      values
      ('first', 'window', 'First', 'smoke', 't', 'main', 0.1, 0.9, 'left', false, 'standing'),
      ('second', 'door', 'Second', 'smoke', 't', 'main', 0.1, 0.9, 'left', false, 'standing'),
      ('stays at window', 'window', 'Other', 'smoke', 't', 'main', 0.1, 0.9, 'left', false, 'standing'),
      ('stays at door', 'door', 'Other', 'smoke', 't', 'main', 0.1, 0.9, 'left', false, 'standing')`);
});

const standingSmoke = {
  name: "Smoke",
  grenade: "smoke",
  side: "t",
  throwPosition: { radarId: RadarId.make("main"), x: 0.1, y: 0.9 },
  mouseButton: "left",
  jumpThrow: false,
  movement: "standing",
  otherMovement: null,
  airTime: null,
  description: null,
} as const;

interface MutationRequest {
  readonly mutator: { readonly mutatorName: string };
  readonly args: ReadonlyJSONValue | undefined;
}

const decodeResults = Schema.decodeUnknownEffect(
  Schema.Struct({
    mutations: Schema.Array(
      Schema.Struct({ result: Schema.Struct({ details: Schema.optionalKey(Schema.Unknown) }) }),
    ),
  }),
);

const rejectionsOf = (results: ReadonlyArray<{ readonly details?: unknown }>) =>
  Array.map(results, ({ details }) => details);

const resultOf = Effect.fnUntraced(function* (
  clientID: string,
  { mutator, args }: MutationRequest,
) {
  const request = new globalThis.Request(
    "http://server.test/api/sync/mutate?schema=zero_0&appID=zero",
    {
      method: "POST",
      body: JSON.stringify({
        clientGroupID: clientID,
        mutations: [
          {
            type: "custom",
            id: 1,
            clientID,
            timestamp: 0,
            name: mutator.mutatorName,
            args: [args],
          },
        ],
        pushVersion: 1,
        timestamp: 0,
        requestID: clientID,
      }),
    },
  );
  const response = yield* mutateBatch(request, UserId.make("owner"));
  const { mutations } = yield* decodeResults(response);

  return Array.map(mutations, ({ result }) => result);
});

interface Race {
  readonly heldUploads: ReadonlyArray<string>;
  readonly first: MutationRequest;
  readonly second: MutationRequest;
}

const resultsOfRace = Effect.fnUntraced(function* ({ heldUploads, first, second }: Race) {
  const db = database();
  const context = yield* Effect.context<never>();
  const run = Effect.runPromiseWith(Context.add(context, Database, db));

  return yield* Effect.promise(async () => {
    const { results } = await db.transaction(async (tx) => {
      await tx.select().from(media).where(inArray(media.id, heldUploads)).for("update");

      const firstResult = run(resultOf("first", first));
      await waitForBlockedTransactions(db.$client, 1);

      const secondResult = run(resultOf("second", second));
      await waitForBlockedTransactions(db.$client, 2);

      return { results: Promise.all([firstResult, secondResult]) };
    });

    return results;
  });
});

const mutationFailures = Effect.map(
  Metric.snapshot,
  Array.filter(({ id }) => id === metrics.mutationFailures),
);

const withOwnMetrics = Effect.provideServiceEffect(
  Metric.MetricRegistry,
  Effect.sync(() => new globalThis.Map()),
);

const moveTo = (
  landingSpotId: string,
  { id, imageMediaId }: { readonly id: string; readonly imageMediaId: string },
) =>
  mutators.grenadeLineups.update({
    id,
    landingSpot: LandingSpotChoice.cases.Existing.make({ id: LandingSpotId.make(landingSpotId) }),
    expectedVersion: 1,
    ...standingSmoke,
    media: { imageMediaIds: [imageMediaId], videoMediaId: null },
  });

it.effect("two Grenade Lineups that swap Landing Spots at the same time are both saved", () =>
  Effect.gen(function* () {
    const results = yield* resultsOfRace({
      heldUploads: [firstUpload, secondUpload],
      first: moveTo("door", { id: "first", imageMediaId: firstUpload }),
      second: moveTo("window", { id: "second", imageMediaId: secondUpload }),
    });
    assert.deepEqual(results, [[{}], [{}]]);

    const failures = yield* mutationFailures;
    assert.isEmpty(failures);
  }).pipe(withOwnMetrics),
);

it.effect(
  "a Grenade Lineup saved while its Radar is being removed is refused for that reason",
  () =>
    Effect.gen(function* () {
      const [, second] = yield* resultsOfRace({
        heldUploads: [roofImage],
        first: mutators.maps.update({
          id: "mirage",
          expectedVersion: 1,
          name: "Mirage",
          logoMediaId: logo,
          radars: [{ id: "main", name: "Main", imageMediaId: mainImage }],
        }),
        second: mutators.grenadeLineups.create({
          id: "third",
          landingSpot: LandingSpotChoice.cases.New.make({
            id: LandingSpotId.make("antenna"),
            radarId: RadarId.make("roof"),
            name: "Antenna",
            x: 0.5,
            y: 0.5,
          }),
          ...standingSmoke,
          media: { imageMediaIds: [firstUpload], videoMediaId: null },
        }),
      });

      assert.deepEqual(rejectionsOf(second), [
        Rejection.cases.MissingRadar.make({ radarId: "roof" }),
      ]);
    }),
);

const mapNamed = (
  name: string,
  {
    id,
    logoMediaId,
    imageMediaId,
  }: { readonly id: string; readonly logoMediaId: string; readonly imageMediaId: string },
) =>
  mutators.maps.create({
    id,
    name,
    logoMediaId,
    radars: [{ id: `${id}-radar`, name: "Main", imageMediaId }],
  });

it.effect("two Maps added with one name at the same time: the second hears the name is taken", () =>
  Effect.gen(function* () {
    const [, second] = yield* resultsOfRace({
      heldUploads: [firstRadarImage],
      first: mapNamed("Inferno", {
        id: "first",
        logoMediaId: firstLogo,
        imageMediaId: firstRadarImage,
      }),
      second: mapNamed("inferno", {
        id: "second",
        logoMediaId: secondLogo,
        imageMediaId: secondRadarImage,
      }),
    });

    assert.deepEqual(rejectionsOf(second), [
      Rejection.cases.MapNameTaken.make({ mapId: "second", name: "inferno" }),
    ]);
  }),
);
