import { eq } from "drizzle-orm";
import { Effect } from "effect";
import { expect, test } from "vite-plus/test";

import { MediaId } from "@cs-grenade/contracts/media";
import { media, mediaDeletion } from "@cs-grenade/db/schema/media";
import { postgresForSuite } from "@cs-grenade/db/testing";

import { mediaRecordsFromDatabase } from "@/features/media/media-records";

const database = postgresForSuite();

test("parallel cleanup skips an attachment in progress and enqueues each other upload once", async () => {
  const db = database();
  const before = new Date("2026-01-02T00:00:00Z");
  const createdAt = new Date("2026-01-01T00:00:00Z");
  const attaching = MediaId.make(crypto.randomUUID());
  const expired = Array.from({ length: 10 }, () => MediaId.make(crypto.randomUUID()));
  await db
    .insert(media)
    .values([attaching, ...expired].map((id) => ({ id, kind: "radar" as const, createdAt })));
  const records = mediaRecordsFromDatabase(db);
  const cleanup = () => Effect.runPromise(records.forgetUnused(before, 5));
  await db.transaction(async (tx) => {
    await tx.update(media).set({ attachedAt: before }).where(eq(media.id, attaching));
    const [first, second] = await Promise.all([cleanup(), cleanup()]);
    expect([...first, ...second].sort()).toEqual(expired.sort());
  });
  expect(await cleanup()).toEqual([]);
  expect(await db.select({ id: media.id }).from(media)).toEqual([{ id: attaching }]);
  expect(await db.select().from(mediaDeletion)).toHaveLength(expired.length);
  const acknowledgements = await Promise.all(
    [1, 2].map(() => Effect.runPromise(records.acknowledgeDeletion(expired))),
  );
  expect(acknowledgements.reduce((sum, count) => sum + count, 0)).toBe(expired.length);
  expect(await db.select().from(mediaDeletion)).toEqual([]);
});
