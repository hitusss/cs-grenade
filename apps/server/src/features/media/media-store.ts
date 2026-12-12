import type { RangeRequest } from "./byte-range.ts";

import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", { cause: Schema.Defect() }) {}

/** The part of the file asked for starts past its end. */
export class RangeNotSatisfiable extends Schema.TaggedError<
  RangeNotSatisfiable,
  { readonly brand: unique symbol }
>()("RangeNotSatisfiable", {}) {}

export interface StoredMediaInfo {
  /** The whole file's size, even when only a part of it is read. */
  readonly size: number;
  readonly etag: string;
  readonly contentType: string | undefined;
}

export interface StoredMedia extends StoredMediaInfo {
  /** The file, or the part of it asked for. */
  readonly body: ReadableStream<Uint8Array>;
}

export interface MediaStoreService {
  readonly put: (
    key: string,
    bytes: Uint8Array,
    contentType: string,
  ) => Effect.Effect<void, MediaStoreError>;
  readonly head: (key: string) => Effect.Effect<Option.Option<StoredMediaInfo>, MediaStoreError>;
  /** The file, or the part `range` asks for, with the whole file's size, in one read. */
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

/** The part of Cloudflare's `R2Bucket` that media needs. */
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

/** Where an upload's file lives in R2. */
export const mediaKey = (id: string) => `media/${id}`;

const missing = Effect.die(new Error("No media bucket is bound to this request"));

/**
 * Where uploaded media lives. The worker binds R2 to each request, the way it passes
 * its other bindings through the ConfigProvider; without one, using it is a defect.
 */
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
  put: Effect.fn("MediaStore.put")(function* (key, bytes, contentType) {
    yield* Effect.tryPromise({
      try: () => bucket.put(key, bytes, { httpMetadata: { contentType } }),
      catch: (cause) => new MediaStoreError({ cause }),
    });
  }),
  head: Effect.fn("MediaStore.head")(function* (key) {
    const object = yield* Effect.tryPromise({
      try: () => bucket.head(key),
      catch: (cause) => new MediaStoreError({ cause }),
    });
    return Option.map(Option.fromNullishOr(object), infoOf);
  }),
  get: Effect.fn("MediaStore.get")(function* (key, range) {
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
  }),
  delete: Effect.fn("MediaStore.delete")(function* (keys) {
    // R2 deletes up to 1,000 keys at a time.
    for (let start = 0; start < keys.length; start += 1000) {
      yield* Effect.tryPromise({
        try: () => bucket.delete(keys.slice(start, start + 1000)),
        catch: (cause) => new MediaStoreError({ cause }),
      });
    }
  }),
});
