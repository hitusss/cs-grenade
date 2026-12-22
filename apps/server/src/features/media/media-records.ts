import type { AnyRelations } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { and, eq, gt, inArray, isNull, lt } from "drizzle-orm";
import { Array, Context, Effect, Layer, Option, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { MediaId, MediaKind } from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";
import { media, mediaDeletion } from "@cs-grenade/db/schema/media";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

export class MediaRecordsError extends Schema.TaggedError<
  MediaRecordsError,
  { readonly brand: unique symbol }
>()("MediaRecordsError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const mediaRecordsErrors = {
  [MediaRecordsError.identifier]: "database",
} as const;

export const MediaRecord = Schema.Struct({
  id: MediaId,
  kind: MediaKind,
  uploadedById: Schema.OptionFromNullOr(UserId),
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
    after: Option.Option<MediaId>,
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
      const database = yield* Database;

      return mediaRecordsFromDatabase(database);
    }),
  );
}

export const mediaRecordsFromDatabase = <
  Result extends PgQueryResultHKT,
  Relations extends AnyRelations,
>(
  database: PgAsyncDatabase<Result, Relations>,
) =>
  MediaRecords.of({
    record: Effect.fn(operations.record)(function* (upload) {
      yield* query(operations.record, () => database.insert(media).values(upload));
    }, observeOperation.record),
    find: Effect.fn(operations.find)(function* (id) {
      const rows = yield* query(operations.find, () =>
        database.select().from(media).where(eq(media.id, id)),
      );
      const firstRow = Array.head(rows);
      if (Option.isNone(firstRow)) {
        return Option.none();
      }

      const row = firstRow.value;
      const record = yield* Effect.mapError(
        decodeRecord({
          ...row,
          uploadedById: row.uploadedById,
          attached: row.attachedAt !== null,
        }),
        recordsError(operations.find),
      );

      return Option.some(record);
    }, observeOperation.find),
    pendingDeletions: Effect.fn(operations.pendingDeletions)(function* (after, limit) {
      const rows = yield* query(operations.pendingDeletions, () =>
        database
          .select()
          .from(mediaDeletion)
          .where(Option.isSome(after) ? gt(mediaDeletion.id, after.value) : undefined)
          .orderBy(mediaDeletion.id)
          .limit(limit),
      );

      const deletions = yield* Effect.mapError(
        decodeDeletions(rows),
        recordsError(operations.pendingDeletions),
      );

      return Array.map(deletions, ({ id }) => id);
    }, observeOperation.pendingDeletions),
    forgetUnused: Effect.fn(operations.forgetUnused)(function* (before, limit) {
      return yield* query(operations.forgetUnused, () =>
        database.transaction(async (tx) => {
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
          if (Array.isReadonlyArrayEmpty(removed)) {
            return [];
          }

          const deletions = await decodeDeletionsInTransaction(removed);

          await tx.insert(mediaDeletion).values([...deletions]);

          return Array.map(deletions, ({ id }) => id);
        }),
      );
    }, observeOperation.forgetUnused),
    acknowledgeDeletion: Effect.fn(operations.acknowledgeDeletion)(function* (ids) {
      const acknowledged = yield* query(operations.acknowledgeDeletion, () =>
        database
          .delete(mediaDeletion)
          .where(inArray(mediaDeletion.id, ids))
          .returning({ id: mediaDeletion.id }),
      );

      return acknowledged.length;
    }, observeOperation.acknowledgeDeletion),
  });
