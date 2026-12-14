import type { MediaKind } from "@cs-grenade/contracts/media";

import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { Database } from "@cs-grenade/db";
import { media } from "@cs-grenade/db/schema/media";

import { observeOperation } from "../../operation-telemetry.ts";
import { operations } from "../../telemetry-names.ts";

export class MediaRecordsError extends Schema.TaggedError<
  MediaRecordsError,
  { readonly brand: unique symbol }
>()("MediaRecordsError", { cause: Schema.Defect() }) {}

export interface MediaRecord {
  readonly id: string;
  readonly kind: MediaKind;
  readonly uploadedById: string | null;
  readonly attached: boolean;
}

export interface MediaRecordsService {
  readonly record: (upload: {
    readonly id: string;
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
        Effect.tryPromise({ try: run, catch: (cause) => new MediaRecordsError({ cause }) });
      return MediaRecords.of({
        record: Effect.fn(operations.record)(function* (upload) {
          yield* query(() => db.insert(media).values(upload));
        }, observeOperation(operations.record)),
        find: Effect.fn(operations.find)(function* (id) {
          const [row] = yield* query(() => db.select().from(media).where(eq(media.id, id)));
          return Option.map(Option.fromNullishOr(row), (found) => ({
            id: found.id,
            kind: found.kind,
            uploadedById: found.uploadedById,
            attached: found.attachedAt !== null,
          }));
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
