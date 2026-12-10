import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export class MediaStoreError extends Schema.TaggedError<
  MediaStoreError,
  { readonly brand: unique symbol }
>()("MediaStoreError", { cause: Schema.Defect() }) {}

export interface StoredMedia {
  readonly body: ReadableStream<Uint8Array>;
  readonly size: number;
  readonly etag: string;
  readonly contentType: string | undefined;
}

export interface MediaStoreService {
  readonly put: (
    key: string,
    bytes: Uint8Array,
    contentType: string,
  ) => Effect.Effect<void, MediaStoreError>;
  readonly get: (key: string) => Effect.Effect<Option.Option<StoredMedia>, MediaStoreError>;
  readonly delete: (keys: ReadonlyArray<string>) => Effect.Effect<void, MediaStoreError>;
}

/** The part of Cloudflare's `R2Bucket` that media needs. */
export interface MediaBucket {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{
    readonly body: ReadableStream<Uint8Array>;
    readonly size: number;
    readonly httpEtag: string;
    readonly httpMetadata?: { readonly contentType?: string } | undefined;
  } | null>;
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
  { defaultValue: () => ({ put: () => missing, get: () => missing, delete: () => missing }) },
);

export const mediaStoreFromBucket = (bucket: MediaBucket): MediaStoreService => ({
  put: Effect.fn("MediaStore.put")(function* (key, bytes, contentType) {
    yield* Effect.tryPromise({
      try: () => bucket.put(key, bytes, { httpMetadata: { contentType } }),
      catch: (cause) => new MediaStoreError({ cause }),
    });
  }),
  get: Effect.fn("MediaStore.get")(function* (key) {
    const object = yield* Effect.tryPromise({
      try: () => bucket.get(key),
      catch: (cause) => new MediaStoreError({ cause }),
    });
    return Option.map(Option.fromNullishOr(object), (found) => ({
      body: found.body,
      size: found.size,
      etag: found.httpEtag,
      contentType: found.httpMetadata?.contentType,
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
