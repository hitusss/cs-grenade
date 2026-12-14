import type { RangeRequest } from "./byte-range.ts";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { observeOperation } from "../../operation-telemetry.ts";
import { operations } from "../../telemetry-names.ts";

export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", { cause: Schema.Defect() }) {}

export class RangeNotSatisfiable extends Schema.TaggedError<
  RangeNotSatisfiable,
  { readonly brand: unique symbol }
>()("RangeNotSatisfiable", {}) {}

export interface StoredMediaInfo {
  readonly size: number;
  readonly etag: string;
  readonly contentType: string | undefined;
}

export interface StoredMedia extends StoredMediaInfo {
  readonly body: ReadableStream<Uint8Array>;
}

export interface MediaStoreService {
  readonly put: (
    key: string,
    bytes: Uint8Array,
    contentType: string,
  ) => Effect.Effect<void, MediaStoreError>;
  readonly head: (key: string) => Effect.Effect<Option.Option<StoredMediaInfo>, MediaStoreError>;
  readonly get: (
    key: string,
    range: RangeRequest,
  ) => Effect.Effect<Option.Option<StoredMedia>, MediaStoreError | RangeNotSatisfiable>;
  readonly delete: (keys: ReadonlyArray<string>) => Effect.Effect<void, MediaStoreError>;
}

interface MediaBucketObject {
  readonly size: number;
  readonly httpEtag: string;
  readonly httpMetadata?: { readonly contentType?: string } | undefined;
}

const infoOf = (object: MediaBucketObject): StoredMediaInfo => ({
  size: object.size,
  etag: object.httpEtag,
  contentType: object.httpMetadata?.contentType,
});

export interface MediaBucket {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  head(key: string): Promise<MediaBucketObject | null>;
  get(
    key: string,
    options?: {
      range?: { offset: number; length?: number } | { suffix: number };
    },
  ): Promise<(MediaBucketObject & { readonly body: ReadableStream<Uint8Array> }) | null>;
  delete(keys: Array<string>): Promise<void>;
}

export const mediaKey = (id: string) => `media/${id}`;

const missing = Effect.die(new Error("No media bucket is bound to this request"));

export const MediaStore = Context.Reference<MediaStoreService>(
  "@cs-grenade/server/features/media/MediaStore",
  {
    defaultValue: () => ({
      put: () => missing,
      head: () => missing,
      get: () => missing,
      delete: () => missing,
    }),
  },
);

/** R2 rejects a range it can't satisfy with an error whose message ends in this code. */
/** R2 deletes up to 1,000 keys at a time. */
const r2MaxDeleteKeys = 1000;

const isUnsatisfiableRange = (cause: unknown) =>
  cause instanceof Error && cause.message.endsWith("(10039)");

const bucketRangeOf = (range: RangeRequest) => {
  switch (range._tag) {
    case "Whole":
      return undefined;
    case "From":
      return range.length === undefined
        ? { offset: range.offset }
        : { offset: range.offset, length: range.length };
    case "Last":
      return { suffix: range.suffix };
  }
};

export const mediaStoreFromBucket = (bucket: MediaBucket): MediaStoreService => ({
  put: Effect.fn(operations.put)(function* (key, bytes, contentType) {
    yield* Effect.tryPromise({
      try: () => bucket.put(key, bytes, { httpMetadata: { contentType } }),
      catch: (cause) => new MediaStoreError({ cause }),
    });
  }, observeOperation(operations.put)),
  head: Effect.fn(operations.head)(function* (key) {
    const object = yield* Effect.tryPromise({
      try: () => bucket.head(key),
      catch: (cause) => new MediaStoreError({ cause }),
    });
    return Option.map(Option.fromNullishOr(object), infoOf);
  }, observeOperation(operations.head)),
  get: Effect.fn(operations.get)(function* (key, range) {
    const bucketRange = bucketRangeOf(range);
    const object = yield* Effect.tryPromise({
      try: () => bucket.get(key, bucketRange === undefined ? undefined : { range: bucketRange }),
      catch: (cause) =>
        isUnsatisfiableRange(cause) ? new RangeNotSatisfiable() : new MediaStoreError({ cause }),
    });
    return Option.map(Option.fromNullishOr(object), (found) => ({
      ...infoOf(found),
      body: found.body,
    }));
  }, observeOperation(operations.get)),
  delete: Effect.fn(operations.delete)(function* (keys) {
    for (let start = 0; start < keys.length; start += r2MaxDeleteKeys) {
      yield* Effect.tryPromise({
        try: () => bucket.delete(keys.slice(start, start + r2MaxDeleteKeys)),
        catch: (cause) => new MediaStoreError({ cause }),
      });
    }
  }, observeOperation(operations.delete)),
});
