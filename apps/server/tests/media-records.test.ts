import { resolve } from "node:path";
import { expect, it } from "@effect/vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Effect } from "effect";

import { MediaId } from "@cs-grenade/contracts/media";
import { media, mediaDeletion } from "@cs-grenade/db/schema/media";

import { mediaRecordsFromDatabase } from "@/features/media/media-records";

it.effect(
  "cleanup atomically enqueues removed uploads and replays them until acknowledged",
  () =>
    Effect.gen(function* () {
      const client = yield* Effect.acquireRelease(
        Effect.tryPromise(() => PGlite.create()),
        (client) => Effect.promise(() => client.close()),
      );
      const db = drizzle({ client });
      yield* Effect.tryPromise(() =>
        migrate(db, {
          migrationsFolder: resolve(import.meta.dirname, "../../../packages/db/migrations"),
        }),
      );
      const records = mediaRecordsFromDatabase(db);
      const id = MediaId.make(crypto.randomUUID());
      const attached = MediaId.make(crypto.randomUUID());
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
      expect((yield* Effect.flip(records.forgetUnused(before, 10)))._tag).toBe("MediaRecordsError");
      expect((yield* records.find(id))._tag).toBe("Some");
      yield* Effect.tryPromise(() =>
        client.exec("ALTER TABLE media_deletion DROP CONSTRAINT unavailable"),
      );
      expect(yield* records.forgetUnused(before, 10)).toEqual([id]);
      expect((yield* records.find(id))._tag).toBe("None");
      expect((yield* records.find(attached))._tag).toBe("Some");
      expect(yield* Effect.tryPromise(() => db.select().from(mediaDeletion))).toEqual([{ id }]);
      const restarted = mediaRecordsFromDatabase(db);
      expect(yield* restarted.forgetUnused(before, 10)).toEqual([]);
      expect(yield* restarted.pendingDeletions(undefined, 10)).toEqual([id]);
      expect(yield* restarted.pendingDeletions(id, 10)).toEqual([]);
      expect(yield* restarted.acknowledgeDeletion([id])).toBe(1);
      expect(yield* restarted.acknowledgeDeletion([id])).toBe(0);
      expect(yield* restarted.pendingDeletions(undefined, 10)).toEqual([]);
      expect(yield* restarted.forgetUnused(before, 10)).toEqual([]);
    }),
  15000,
);
