import { assert, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect } from "effect";

import { MediaId } from "@cs-grenade/contracts/media";
import { media, mediaDeletion } from "@cs-grenade/db/schema/media";
import { postgresForSuite } from "@cs-grenade/db/testing";

import { mediaRecordsFromDatabase } from "@/features/media/media-records";

const database = postgresForSuite();

it.effect(
  "parallel cleanup skips an attachment in progress and enqueues each other upload once",
  () =>
    Effect.gen(function* () {
      const db = database();
      const before = DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-02T00:00:00Z"));
      const createdAt = DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00Z"));
      const attaching = MediaId.make("00000000-0000-4000-8000-000000000010");
      const expired = Array.makeBy(10, (i) =>
        MediaId.make(`00000000-0000-4000-8000-00000000000${i}`),
      );
      const uploads = Array.map([attaching, ...expired], (id) => ({
        id,
        kind: "radar" as const,
        createdAt,
      }));
      yield* Effect.tryPromise(() => db.insert(media).values(uploads));

      const records = mediaRecordsFromDatabase(db);
      const cleanup = records.forgetUnused(before, 5);
      const context = yield* Effect.context<never>();
      const runCleanup = Effect.runPromiseWith(context);
      const [first, second] = yield* Effect.tryPromise(() =>
        db.transaction(async (tx) => {
          await tx.update(media).set({ attachedAt: before }).where(eq(media.id, attaching));

          return runCleanup(Effect.all([cleanup, cleanup], { concurrency: "unbounded" }));
        }),
      );
      assert.sameMembers([...first, ...second], expired);

      const remaining = yield* cleanup;
      const attached = yield* Effect.tryPromise(() => db.select({ id: media.id }).from(media));
      const pending = yield* Effect.tryPromise(() => db.select().from(mediaDeletion));
      assert.deepEqual(remaining, []);
      assert.deepEqual(attached, [{ id: attaching }]);
      assert.lengthOf(pending, expired.length);

      const acknowledge = records.acknowledgeDeletion(expired);
      const [a, b] = yield* Effect.all([acknowledge, acknowledge], { concurrency: "unbounded" });
      const outstanding = yield* Effect.tryPromise(() => db.select().from(mediaDeletion));
      assert.strictEqual(a + b, expired.length);
      assert.deepEqual(outstanding, []);
    }),
);
