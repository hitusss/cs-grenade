import type { AnyRelations } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { and, eq, gt, inArray, isNull, lt, notExists } from "drizzle-orm";
import { Array, Context, Effect, Layer, Option, Schema } from "effect";

import { UserId } from "@cs-grenade/contracts/auth";
import { MediaId, MediaKind } from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";
import { grenadeLineup, grenadeLineupImage } from "@cs-grenade/db/schema/grenade-lineups";
import { map, radar } from "@cs-grenade/db/schema/maps";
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
export type MediaRecord = typeof MediaRecord.Type;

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
  "@cs-grenade/server/features/media/media-records/MediaRecords",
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
    }, observeOperation.media.record),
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
          attached: row.attachedAt !== null,
        }),
        recordsError(operations.find),
      );

      return Option.some(record);
    }, observeOperation.media.find),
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
    }, observeOperation.media.pendingDeletions),
    forgetUnused: Effect.fn(operations.forgetUnused)(function* (before, limit) {
      return yield* query(operations.forgetUnused, () =>
        database.transaction(async (tx) => {
          const isUnreferenced = and(
            notExists(tx.select().from(map).where(eq(map.logoMediaId, media.id))),
            notExists(tx.select().from(radar).where(eq(radar.imageMediaId, media.id))),
            notExists(
              tx.select().from(grenadeLineup).where(eq(grenadeLineup.videoMediaId, media.id)),
            ),
            notExists(
              tx.select().from(grenadeLineupImage).where(eq(grenadeLineupImage.mediaId, media.id)),
            ),
          );

          const unused = await tx
            .select({ id: media.id })
            .from(media)
            .where(and(isNull(media.attachedAt), lt(media.createdAt, before), isUnreferenced))
            .orderBy(media.createdAt)
            .limit(limit)
            .for("update", { skipLocked: true });
          if (Array.isReadonlyArrayEmpty(unused)) {
            return [];
          }

          const deletions = await decodeDeletionsInTransaction(unused);
          const ids = Array.map(deletions, ({ id }) => id);

          await tx.delete(media).where(inArray(media.id, ids));
          await tx.insert(mediaDeletion).values([...deletions]);

          return ids;
        }),
      );
    }, observeOperation.media.forgetUnused),
    acknowledgeDeletion: Effect.fn(operations.acknowledgeDeletion)(function* (ids) {
      const acknowledged = yield* query(operations.acknowledgeDeletion, () =>
        database
          .delete(mediaDeletion)
          .where(inArray(mediaDeletion.id, ids))
          .returning({ id: mediaDeletion.id }),
      );

      return acknowledged.length;
    }, observeOperation.media.acknowledgeDeletion),
  });
