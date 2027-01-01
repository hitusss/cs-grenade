import { assert, it } from "@effect/vitest";
import { drizzle } from "drizzle-orm/pglite";
import { DateTime, Effect, Option } from "effect";

import { MediaId } from "@cs-grenade/contracts/media";

import { mediaRecordsFromDatabase } from "@/features/media/media-records";
import { scopedPGlite } from "./scoped-pglite.ts";

it.effect("cleanup keeps an upload's record when it can't queue the file for deletion", () =>
  Effect.gen(function* () {
    const client = yield* scopedPGlite;
    const records = mediaRecordsFromDatabase(drizzle({ client }));
    const unused = MediaId.make("00000000-0000-4000-8000-000000000001");
    yield* Effect.tryPromise(() =>
      client.exec(`
        insert into media (id, kind, created_at) values ('${unused}', 'radar', '2026-01-01');
        alter table media_deletion add constraint unavailable check (false)`),
    );

    const failure = yield* Effect.flip(
      records.forgetUnused(DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-02T00:00:00Z")), 10),
    );
    assert.strictEqual(failure._tag, "MediaRecordsError");

    const record = yield* records.find(unused);
    assert.isTrue(Option.isSome(record));
  }),
);

it.effect("cleanup keeps files still in use, even if they are recorded as unused", () =>
  Effect.gen(function* () {
    const client = yield* scopedPGlite;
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

    const removed = yield* records.forgetUnused(
      DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-03T00:00:00Z")),
      1,
    );
    assert.deepEqual(removed, [unused]);
  }),
);
