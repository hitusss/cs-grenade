import { assert, it } from "@effect/vitest";
import { assertNone, deepStrictEqual } from "@effect/vitest/utils";
import { drizzle } from "drizzle-orm/pglite";
import { Effect, Option } from "effect";

import { MediaId } from "@cs-grenade/contracts/media";
import { media, mediaDeletion } from "@cs-grenade/db/schema/media";
import { migratedPGlite } from "@cs-grenade/db/testing";

import { mediaRecordsFromDatabase } from "@/features/media/media-records";

it.effect(
  "cleanup atomically enqueues removed uploads and replays them until acknowledged",
  () =>
    Effect.gen(function* () {
      const client = yield* Effect.acquireRelease(Effect.sync(migratedPGlite), (client) =>
        Effect.promise(() => client.close()),
      );
      const db = drizzle({ client });
      const records = mediaRecordsFromDatabase(db);
      const id = MediaId.make("00000000-0000-4000-8000-000000000001");
      const attached = MediaId.make("00000000-0000-4000-8000-000000000002");
      const before = new Date("2026-01-02T00:00:00Z");
      const createdAt = new Date("2026-01-01T00:00:00Z");
      yield* Effect.tryPromise(() =>
        db.insert(media).values([
          { id, kind: "radar", createdAt },
          { id: attached, kind: "radar", createdAt, attachedAt: createdAt },
        ]),
      );
      yield* Effect.tryPromise(() =>
        client.exec("ALTER TABLE media_deletion ADD CONSTRAINT unavailable CHECK (false)"),
      );

      const failure = yield* Effect.flip(records.forgetUnused(before, 10));
      deepStrictEqual(failure._tag, "MediaRecordsError");
      const rolledBackRecord = yield* records.find(id);
      assert.isTrue(Option.isSome(rolledBackRecord));

      yield* Effect.tryPromise(() =>
        client.exec("ALTER TABLE media_deletion DROP CONSTRAINT unavailable"),
      );

      const removed = yield* records.forgetUnused(before, 10);
      const removedRecord = yield* records.find(id);
      const attachedRecord = yield* records.find(attached);
      const pending = yield* Effect.tryPromise(() => db.select().from(mediaDeletion));
      assert.deepEqual(removed, [id]);
      assertNone(removedRecord);
      assert.isTrue(Option.isSome(attachedRecord));
      assert.deepEqual(pending, [{ id }]);

      const restarted = mediaRecordsFromDatabase(db);
      const duplicate = yield* restarted.forgetUnused(before, 10);
      const replay = yield* restarted.pendingDeletions(Option.none(), 10);
      const remaining = yield* restarted.pendingDeletions(Option.some(id), 10);
      assert.deepEqual(duplicate, []);
      assert.deepEqual(replay, [id]);
      assert.deepEqual(remaining, []);

      const acknowledged = yield* restarted.acknowledgeDeletion([id]);
      const repeated = yield* restarted.acknowledgeDeletion([id]);
      const outstanding = yield* restarted.pendingDeletions(Option.none(), 10);
      const unused = yield* restarted.forgetUnused(before, 10);
      assert.strictEqual(acknowledged, 1);
      assert.strictEqual(repeated, 0);
      assert.deepEqual(outstanding, []);
      assert.deepEqual(unused, []);
    }),
  15000,
);

it.effect("cleanup keeps files still in use, even if they are recorded as unused", () =>
  Effect.gen(function* () {
    const client = yield* Effect.acquireRelease(Effect.sync(migratedPGlite), (client) =>
      Effect.promise(() => client.close()),
    );
    const records = mediaRecordsFromDatabase(drizzle({ client }));
    const unused = MediaId.make("00000000-0000-4000-8000-000000000009");
    yield* Effect.tryPromise(() =>
      client.exec(`
        insert into media (id, kind, created_at) values
          ('logo', 'mapLogo', '2026-01-01'), ('radar', 'radar', '2026-01-01'),
          ('video', 'grenadeLineupVideo', '2026-01-01'),
          ('image', 'grenadeLineupImage', '2026-01-01'),
          ('${unused}', 'grenadeLineupVideo', '2026-01-02');
        insert into map (id, name, logo_media_id) values ('mirage', 'Mirage', 'logo');
        insert into radar (id, map_id, name, image_media_id, sort_order)
          values ('main', 'mirage', 'Main', 'radar', 0);
        insert into landing_spot (id, radar_id, name, x, y)
          values ('window', 'main', 'Window', 0.5, 0.5);
        insert into grenade_lineup
          (id, landing_spot_id, name, grenade, side, throw_radar_id, throw_x, throw_y, mouse_button, jump_throw, movement, video_media_id)
          values ('smoke', 'window', 'Smoke', 'smoke', 't', 'main', 0.1, 0.9, 'left', false, 'standing', 'video');
        insert into grenade_lineup_image (media_id, grenade_lineup_id, sort_order)
          values ('image', 'smoke', 0)`),
    );

    const removed = yield* records.forgetUnused(new Date("2026-01-03T00:00:00Z"), 1);
    assert.deepEqual(removed, [unused]);
  }),
);
