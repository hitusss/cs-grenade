import type { AnyRelations } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { and, eq, gt, inArray, isNull, lt } from "drizzle-orm";
import { Context, Effect, Layer, Option, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { MediaId, MediaKind } from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";
import { media, mediaDeletion } from "@cs-grenade/db/schema/media";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class MediaRecordsError extends Schema.TaggedError<
  MediaRecordsError,
  { readonly brand: unique symbol }
>()("MediaRecordsError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const MediaRecord = Schema.Struct({
  id: MediaId,
  kind: MediaKind,
  uploadedById: Schema.NullOr(UserId),
  attached: Schema.Boolean,
});
export interface MediaRecord extends Schema.Schema.Type<typeof MediaRecord> {}

const Deletions = Schema.Array(Schema.Struct({ id: MediaId }));
const decodeRecord = Schema.decodeUnknownEffect(MediaRecord);
const decodeDeletions = Schema.decodeUnknownEffect(Deletions);
const decodeDeletionsInTransaction = Schema.decodeUnknownPromise(Deletions);
const recordsError = (operation: string) => (cause: unknown) =>
  new MediaRecordsError({ operation, cause });
const query = <A>(operation: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: recordsError(operation) });

export interface MediaRecordsService {
  readonly record: (upload: {
    readonly id: MediaId;
    readonly kind: MediaKind;
    readonly uploadedById: UserId;
  }) => Effect.Effect<void, MediaRecordsError>;
  readonly find: (id: MediaId) => Effect.Effect<Option.Option<MediaRecord>, MediaRecordsError>;
  readonly pendingDeletions: (
    after: MediaId | undefined,
    limit: number,
  ) => Effect.Effect<ReadonlyArray<MediaId>, MediaRecordsError>;
  readonly forgetUnused: (
    before: Date,
    limit: number,
  ) => Effect.Effect<ReadonlyArray<MediaId>, MediaRecordsError>;
  readonly acknowledgeDeletion: (
    ids: ReadonlyArray<MediaId>,
  ) => Effect.Effect<number, MediaRecordsError>;
}

export class MediaRecords extends Context.Service<MediaRecords, MediaRecordsService>()(
  "@cs-grenade/server/features/media/MediaRecords",
) {
  static readonly layer = Layer.effect(
    MediaRecords,
    Effect.gen(function* () {
      return mediaRecordsFromDatabase(yield* Database);
    }),
  );
}

export const mediaRecordsFromDatabase = <
  Result extends PgQueryResultHKT,
  Relations extends AnyRelations,
>(
  db: PgAsyncDatabase<Result, Relations>,
) =>
  MediaRecords.of({
    record: Effect.fn(operations.record)(function* (upload) {
      yield* query(operations.record, () => db.insert(media).values(upload));
    }, observeOperation(operations.record)),
    find: Effect.fn(operations.find)(function* (id) {
      const [row] = yield* query(operations.find, () =>
        db.select().from(media).where(eq(media.id, id)),
      );
      if (!row) return Option.none();
      const record = yield* decodeRecord({ ...row, attached: row.attachedAt !== null }).pipe(
        Effect.mapError(recordsError(operations.find)),
      );
      return Option.some(record);
    }, observeOperation(operations.find)),
    pendingDeletions: Effect.fn(operations.pendingDeletions)(function* (after, limit) {
      const rows = yield* query(operations.pendingDeletions, () =>
        db
          .select()
          .from(mediaDeletion)
          .where(after === undefined ? undefined : gt(mediaDeletion.id, after))
          .orderBy(mediaDeletion.id)
          .limit(limit),
      );
      const deletions = yield* decodeDeletions(rows).pipe(
        Effect.mapError(recordsError(operations.pendingDeletions)),
      );
      return deletions.map(({ id }) => id);
    }, observeOperation(operations.pendingDeletions)),
    forgetUnused: Effect.fn(operations.forgetUnused)(function* (before, limit) {
      return yield* query(operations.forgetUnused, () =>
        db.transaction(async (tx) => {
          const unused = and(isNull(media.attachedAt), lt(media.createdAt, before));
          const candidates = tx
            .select({ id: media.id })
            .from(media)
            .where(unused)
            .orderBy(media.createdAt)
            .limit(limit)
            .for("update", { skipLocked: true });
          const removed = await tx
            .delete(media)
            .where(and(unused, inArray(media.id, candidates)))
            .returning({ id: media.id });
          if (removed.length === 0) return [];
          const deletions = await decodeDeletionsInTransaction(removed);
          await tx.insert(mediaDeletion).values([...deletions]);
          return deletions.map(({ id }) => id);
        }),
      );
    }, observeOperation(operations.forgetUnused)),
    acknowledgeDeletion: Effect.fn(operations.acknowledgeDeletion)(function* (ids) {
      const acknowledged = yield* query(operations.acknowledgeDeletion, () =>
        db
          .delete(mediaDeletion)
          .where(inArray(mediaDeletion.id, ids))
          .returning({ id: mediaDeletion.id }),
      );
      return acknowledged.length;
    }, observeOperation(operations.acknowledgeDeletion)),
  });
