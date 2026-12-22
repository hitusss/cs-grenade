import type { MediaId } from "@cs-grenade/contracts/media";

import { Array, Context, Effect, Option, Schema } from "effect";

import { RangeRequest } from "@/http/byte-range";
import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", { operation: Schema.String, cause: Schema.Defect() }) {}

export const mediaStoreErrors = {
  [MediaStoreError.identifier]: "storage",
} as const;

const storeError = (operation: string) => (cause: unknown) =>
  new MediaStoreError({ operation, cause });

const transientFailure = Schema.is(
  Schema.Union([
    Schema.Struct({ retryable: Schema.Literal(true) }),
    Schema.Struct({ name: Schema.Literals(["TimeoutError", "NetworkError"]) }),
    Schema.Struct({ status: Schema.Literals([408, 429, 500, 502, 503, 504]) }),
    Schema.Struct({ code: Schema.Literals(["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN"]) }),
  ]),
);

export const isTransientMediaStoreError = (error: MediaStoreError) => transientFailure(error.cause);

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
    upload: { readonly bytes: Uint8Array; readonly contentType: string },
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
  delete(keys: string[]): Promise<void>;
}

export const mediaKey = (id: MediaId) => `media/${id}`;

export class MediaStore extends Context.Service<MediaStore, MediaStoreService>()(
  "@cs-grenade/server/features/media/MediaStore",
) {}

/** R2 deletes up to 1,000 keys at a time. */
const r2MaxDeleteKeys = 1000;

/** R2 rejects a range it can't satisfy with an error whose message ends in this code. */
const r2UnsatisfiableRangeCode = "(10039)";

const isUnsatisfiableRange = (cause: unknown) =>
  cause instanceof Error && cause.message.endsWith(r2UnsatisfiableRangeCode);

const bucketRangeOf = (range: RangeRequest) =>
  RangeRequest.$match(range, {
    Whole: () => undefined,
    From: ({ offset, length }) => (length === undefined ? { offset } : { offset, length }),
    Last: ({ suffix }) => ({ suffix }),
  });

export const mediaStoreFromBucket = (bucket: MediaBucket) =>
  MediaStore.of({
    put: Effect.fn(operations.put)(function* (key, { bytes, contentType }) {
      yield* Effect.tryPromise({
        try: () => bucket.put(key, bytes, { httpMetadata: { contentType } }),
        catch: storeError(operations.put),
      });
    }, observeOperation.put),
    head: Effect.fn(operations.head)(function* (key) {
      const object = yield* Effect.tryPromise({
        try: () => bucket.head(key),
        catch: storeError(operations.head),
      });
      const storedObject = Option.fromNullishOr(object);

      return Option.map(storedObject, infoOf);
    }, observeOperation.head),
    get: Effect.fn(operations.get)(function* (key, range) {
      const bucketRange = bucketRangeOf(range);
      const object = yield* Effect.tryPromise({
        try: () => bucket.get(key, bucketRange === undefined ? undefined : { range: bucketRange }),
        catch: (cause) =>
          isUnsatisfiableRange(cause)
            ? new RangeNotSatisfiable()
            : storeError(operations.get)(cause),
      });
      const storedObject = Option.fromNullishOr(object);

      return Option.map(storedObject, (found) => ({
        ...infoOf(found),
        body: found.body,
      }));
    }, observeOperation.get),
    delete: Effect.fn(operations.delete)(function* (keys) {
      for (const batch of Array.chunksOf(keys, r2MaxDeleteKeys)) {
        yield* Effect.tryPromise({
          try: () => bucket.delete(batch),
          catch: storeError(operations.delete),
        });
      }
    }, observeOperation.delete),
  });
