import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { MediaId, MediaKind } from "@cs-grenade/contracts/media";
import { Database } from "@cs-grenade/db";
import { media } from "@cs-grenade/db/schema/media";

import { observeOperation } from "@/operation-telemetry";
import { operations } from "@/telemetry-names";

export class MediaRecordsError extends Schema.TaggedError<
  MediaRecordsError,
  { readonly brand: unique symbol }
>()("MediaRecordsError", { cause: Schema.Defect() }) {}

export const MediaRecord = Schema.Struct({
  id: MediaId,
  kind: MediaKind,
  uploadedById: Schema.NullOr(Schema.String),
  attached: Schema.Boolean,
});
export interface MediaRecord extends Schema.Schema.Type<typeof MediaRecord> {}

const decodeRecord = Schema.decodeUnknownEffect(MediaRecord);
const recordsError = (cause: unknown) => new MediaRecordsError({ cause });

export interface MediaRecordsService {
  readonly record: (upload: {
    readonly id: MediaId;
    readonly kind: MediaKind;
    readonly uploadedById: string;
  }) => Effect.Effect<void, MediaRecordsError>;
  readonly find: (id: string) => Effect.Effect<Option.Option<MediaRecord>, MediaRecordsError>;
  readonly forgetUnused: (
    before: Date,
    limit: number,
  ) => Effect.Effect<ReadonlyArray<string>, MediaRecordsError>;
}

export class MediaRecords extends Context.Service<MediaRecords, MediaRecordsService>()(
  "@cs-grenade/server/features/media/MediaRecords",
) {
  static readonly layer = Layer.effect(
    MediaRecords,
    Effect.gen(function* () {
      const db = yield* Database;
      const query = <A>(run: () => Promise<A>) =>
        Effect.tryPromise({ try: run, catch: recordsError });
      return MediaRecords.of({
        record: Effect.fn(operations.record)(function* (upload) {
          yield* query(() => db.insert(media).values(upload));
        }, observeOperation(operations.record)),
        find: Effect.fn(operations.find)(function* (id) {
          const [row] = yield* query(() => db.select().from(media).where(eq(media.id, id)));
          if (!row) return Option.none();
          const record = yield* decodeRecord({ ...row, attached: row.attachedAt !== null }).pipe(
            Effect.mapError(recordsError),
          );
          return Option.some(record);
        }, observeOperation(operations.find)),
        forgetUnused: Effect.fn(operations.forgetUnused)(function* (before, limit) {
          const unused = and(isNull(media.attachedAt), lt(media.createdAt, before));
          const rows = yield* query(() =>
            db
              .delete(media)
              .where(
                and(
                  unused,
                  inArray(
                    media.id,
                    db.select({ id: media.id }).from(media).where(unused).limit(limit),
                  ),
                ),
              )
              .returning({ id: media.id }),
          );
          return rows.map((row) => row.id);
        }, observeOperation(operations.forgetUnused)),
      });
    }),
  );
}
