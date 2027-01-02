import type { MediaId } from "@cs-grenade/contracts/media";

import { Array, Context, Effect, Option, pipe, Schema, String } from "effect";

import { RangeRequest } from "@/http/byte-range";
import { observeOperation } from "@/operation-telemetry";
import { operations } from "./telemetry-names.ts";

export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", {
  operation: Schema.String,
  cause: Schema.Defect(),
  code: Schema.optionalKey(Schema.String),
}) {}

export const mediaStoreErrors = {
  [MediaStoreError.identifier]: "storage",
} as const;

// R2 gives an error's code only at the end of its message.
// https://developers.cloudflare.com/r2/api/error-codes/
const trailingCode = /\((\d{5,6})\)$/;

const r2CodeOf = (cause: unknown) =>
  pipe(
    Option.liftPredicate(cause, (value) => value instanceof Error),
    Option.flatMap(({ message }) => String.match(message, trailingCode)),
    Option.flatMap(Array.get(1)),
  );

const storeError = (operation: string) => (cause: unknown) =>
  new MediaStoreError({
    operation,
    cause,
    ...Option.match(r2CodeOf(cause), { onNone: () => ({}), onSome: (code) => ({ code }) }),
  });

const isTemporaryR2Code = Schema.is(
  Schema.Enum({
    InternalError: "10001",
    ServiceUnavailable: "10043",
    ClientDisconnect: "10054",
    TooManyRequests: "10058",
  }),
);

const transientFailure = Schema.is(
  Schema.Union([
    Schema.Struct({ retryable: Schema.Literal(true) }),
    Schema.Struct({ name: Schema.Literals(["TimeoutError", "NetworkError"]) }),
    Schema.Struct({ code: Schema.Literals(["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN"]) }),
  ]),
);

export const isTransientMediaStoreError = ({ code, cause }: MediaStoreError) =>
  isTemporaryR2Code(code) || transientFailure(cause);

export class RangeNotSatisfiable extends Schema.TaggedError<
  RangeNotSatisfiable,
  { readonly brand: unique symbol }
>()("RangeNotSatisfiable", {}) {}

interface StoredMediaInfo {
  readonly size: number;
  readonly etag: string;
  readonly contentType: Option.Option<string>;
}

export interface StoredMedia extends StoredMediaInfo {
  readonly body: ReadableStream<Uint8Array>;
}

interface MediaStoreService {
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
  contentType: Option.fromNullishOr(object.httpMetadata?.contentType),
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

export const mediaKeyOf = (id: MediaId) => `media/${id}`;

export class MediaStore extends Context.Service<MediaStore, MediaStoreService>()(
  "@cs-grenade/server/features/media/media-store/MediaStore",
) {}

const unsatisfiableRangeCode = "10039";

const isUnsatisfiableRange = (cause: unknown) =>
  Option.contains(r2CodeOf(cause), unsatisfiableRangeCode);

const bucketRangeOf = (range: RangeRequest) =>
  RangeRequest.$match(range, {
    Whole: () => undefined,
    From: ({ offset, length }) =>
      Option.match(length, {
        onNone: () => ({ offset }),
        onSome: (requested) => ({ offset, length: requested }),
      }),
    Last: ({ suffix }) => ({ suffix }),
  });

export const mediaStoreFromBucket = (bucket: MediaBucket) =>
  MediaStore.of({
    put: Effect.fn(operations.put)(function* (key, { bytes, contentType }) {
      yield* Effect.tryPromise({
        try: () => bucket.put(key, bytes, { httpMetadata: { contentType } }),
        catch: storeError(operations.put),
      });
    }, observeOperation.media.put),
    head: Effect.fn(operations.head)(function* (key) {
      const object = yield* Effect.tryPromise({
        try: () => bucket.head(key),
        catch: storeError(operations.head),
      });
      const storedObject = Option.fromNullishOr(object);

      return Option.map(storedObject, infoOf);
    }, observeOperation.media.head),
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
    }, observeOperation.media.get),
    delete: Effect.fn(operations.delete)(function* (keys) {
      yield* Effect.tryPromise({
        try: () => bucket.delete([...keys]),
        catch: storeError(operations.delete),
      });
    }, observeOperation.media.delete),
  });
