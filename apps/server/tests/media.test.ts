import { assert, describe, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { Array, DateTime, Effect, Fiber, Layer, Option, Order, Record } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";
import { afterAll, beforeAll } from "vite-plus/test";

import { SignInRequired, UserId } from "@cs-grenade/contracts/auth";
import {
  MediaTooLarge,
  UploadNotAllowed,
  UnsupportedMediaReason,
  UnsupportedMediaType,
  MediaNotFound,
  mediaKindRules,
  SvgProblem,
  MediaId,
  type MediaKind,
} from "@cs-grenade/contracts/media";
import { user } from "@cs-grenade/db/schema/auth";
import { media as mediaTable, mediaDeletion } from "@cs-grenade/db/schema/media";
import { migratedPGlite } from "@cs-grenade/db/testing";
import { resolveAccess, type RoleGrant } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { cleanUpUnusedMedia } from "@/features/media/clean-up";
import { download, respondToUpload, upload } from "@/features/media/handlers";
import {
  mediaRecordsFromDatabase,
  MediaRecords,
  MediaRecordsError,
} from "@/features/media/media-records";
import {
  MediaStore,
  MediaStoreError,
  mediaKeyOf,
  mediaStoreFromBucket,
  type MediaBucket,
} from "@/features/media/media-store";
import { operations } from "@/features/media/telemetry-names";
import { withRecordedSpans } from "./recorded-spans.ts";
import { streamedBody } from "./streamed-body.ts";

const webp = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);

  return bytes;
};

const svg = (content = "") =>
  new TextEncoder().encode(
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50">${content}</svg>`,
  );

const mp4 = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70], 0);

  return bytes;
};

const rangeVideo = () => {
  const video = mp4(100);
  for (let index = 8; index < video.length; index++) {
    video[index] = index;
  }

  return video;
};

const uploadedAt = DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-01T00:00:00Z"));
const twoDaysLater = DateTime.toDateUtc(DateTime.makeUnsafe("2026-01-03T00:00:00Z"));

const mapper: RoleGrant = { id: "mappers", rank: 1, permissions: ["map.update"] };
const viewer: RoleGrant = { id: "viewers", rank: 1, permissions: ["map.read"] };
const author: RoleGrant = { id: "authors", rank: 1, permissions: ["grenadeLineup.create"] };

const request = HttpServerRequest.fromWeb(new globalThis.Request("http://server.test/api/media"));

const uploadRequest = (init: RequestInit) => {
  const request = new globalThis.Request("http://server.test/api/media", {
    method: "POST",
    ...init,
  });
  if (!request.headers.has("content-type")) {
    request.headers.set("content-type", "application/octet-stream");
  }

  return HttpServerRequest.fromWeb(request);
};

const uploadOf = (bytes: Uint8Array) => uploadRequest({ body: Uint8Array.from(bytes) });

interface RangeHeaders {
  readonly range: string;
  readonly ifRange?: string;
}

const requestFor = ({ range, ifRange }: RangeHeaders) => {
  const headers = new Headers({ range });
  if (ifRange !== undefined) {
    headers.set("if-range", ifRange);
  }

  return HttpServerRequest.fromWeb(
    new globalThis.Request("http://server.test/api/media", { headers }),
  );
};

const client = migratedPGlite();
const database = drizzle({ client });

beforeAll(() =>
  database.insert(user).values(
    Array.map(["owner", "mapper", "author", "player"], (id) => ({
      id,
      name: id,
      email: `${id}@server.test`,
    })),
  ),
);

afterAll(() => client.close());

const storedMedia = Effect.gen(function* () {
  yield* Effect.promise(() => client.exec("truncate media, media_deletion cascade"));

  const files = new globalThis.Map<string, { bytes: Uint8Array; contentType: string }>();
  const bucket: MediaBucket = {
    put: async (key, bytes, { httpMetadata }) => {
      files.set(key, { bytes, contentType: httpMetadata.contentType });
    },
    head: async (key) => {
      const file = files.get(key);
      return file
        ? {
            size: file.bytes.byteLength,
            httpEtag: '"etag"',
            httpMetadata: { contentType: file.contentType },
          }
        : null;
    },
    get: async (key, options) => {
      if (options?.range !== undefined) {
        throw new Error("The test storage has no answer for this range. Use storeAnsweringRange.");
      }

      const file = files.get(key);
      return file
        ? {
            body: new Blob([Uint8Array.from(file.bytes)]).stream(),
            size: file.bytes.byteLength,
            httpEtag: '"etag"',
            httpMetadata: { contentType: file.contentType },
          }
        : null;
    },
    delete: async (keys) => {
      for (const key of keys) {
        files.delete(key);
      }
    },
  };
  const records = mediaRecordsFromDatabase(database);
  const rows = Effect.promise(() => database.select().from(mediaTable));
  const pending = Effect.promise(async () => {
    const deletions = await database.select().from(mediaDeletion);
    return Array.map(deletions, ({ id }) => id);
  });
  const attach = (id: MediaId) =>
    Effect.promise(() =>
      database.update(mediaTable).set({ attachedAt: uploadedAt }).where(eq(mediaTable.id, id)),
    );
  const setUploadTime = (id: MediaId, createdAt: Date) =>
    Effect.promise(() =>
      database.update(mediaTable).set({ createdAt }).where(eq(mediaTable.id, id)),
    );

  return {
    bucket,
    files,
    rows,
    attach,
    setUploadTime,
    pending,
    records,
    layer: Layer.succeed(MediaRecords, records),
    store: mediaStoreFromBucket(bucket),
  };
});

type StoredMedia = Effect.Success<typeof storedMedia>;

interface Actor {
  readonly userId: Option.Option<string>;
  readonly roles?: ReadonlyArray<RoleGrant>;
}

const as = (media: StoredMedia, { userId, roles = [] }: Actor) =>
  Layer.mergeAll(
    Layer.succeed(
      Auth,
      Auth.of({
        handler: () => Promise.reject(new Error("Not used by media")),
        userId: () => Effect.succeed(Option.map(userId, (id) => UserId.make(id))),
      }),
    ),
    Layer.succeed(
      MemberAccess,
      MemberAccess.of({
        load: (id) =>
          Effect.succeed(resolveAccess({ userId: id, ownerId: Option.some("owner"), roles })),
      }),
    ),
    media.layer,
    Layer.succeed(MediaStore, media.store),
  );

interface UploadInput {
  readonly roles?: ReadonlyArray<RoleGrant>;
  readonly kind: MediaKind;
  readonly bytes: Uint8Array;
}

const uploadAs = (media: StoredMedia, { userId, roles = [], kind, bytes }: Actor & UploadInput) =>
  Effect.provide(upload(uploadOf(bytes), kind), as(media, { userId, roles }));

const uploaded = (media: StoredMedia, kind: MediaKind = "mapLogo") =>
  upload(uploadOf(webp()), kind).pipe(
    Effect.provide(as(media, { userId: Option.some("mapper"), roles: [mapper] })),
    Effect.map(({ id }) => id),
  );

describe("uploading media", () => {
  it.effect("follows its kind's upload Permissions, and records who uploaded it", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;

      const signedOut = yield* Effect.flip(
        uploadAs(media, {
          userId: Option.none(),
          roles: [],
          kind: "mapLogo",
          bytes: webp(),
        }),
      );
      deepStrictEqual(signedOut, new SignInRequired());

      const denied = yield* Effect.flip(
        uploadAs(media, {
          userId: Option.some("player"),
          roles: [],
          kind: "mapLogo",
          bytes: webp(),
        }),
      );
      deepStrictEqual(denied, new UploadNotAllowed());

      const accepted = yield* uploadAs(media, {
        userId: Option.some("mapper"),
        roles: [mapper],
        kind: "mapLogo",
        bytes: webp(),
      });
      assert.isDefined(accepted.id);

      const rows = yield* media.rows;
      assert.lengthOf(rows, 1);

      const [row] = rows;
      assert.isDefined(row);
      assert.deepInclude(row, {
        kind: "mapLogo",
        uploadedById: "mapper",
        attachedAt: null,
      });
      assert.strictEqual(media.files.get(mediaKeyOf(accepted.id))?.contentType, "image/webp");
    }),
  );

  it.effect("keeps a Radar's SVG as it is, and serves it so that no script in it can run", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const mapperServices = as(media, { userId: Option.some("mapper"), roles: [mapper] });
      const bytes = svg("<path d='M0 0h9'/>");
      const { id } = yield* upload(uploadOf(bytes), "radar").pipe(Effect.provide(mapperServices));
      const downloaded = yield* download(request, id).pipe(Effect.provide(mapperServices));
      const response = HttpServerResponse.toWeb(downloaded);
      const served = yield* Effect.promise(() => response.arrayBuffer());

      assert.deepEqual(new Uint8Array(served), bytes);
      assert.strictEqual(response.headers.get("content-type"), "image/svg+xml");
      assert.strictEqual(
        response.headers.get("content-security-policy"),
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
      );
    }),
  );

  it.effect("refuses a Radar's SVG that contains a script", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const refused = yield* Effect.flip(
        uploadAs(media, {
          userId: Option.some("mapper"),
          roles: [mapper],
          kind: "radar",
          bytes: svg("<script>alert(1)</script>"),
        }),
      );

      deepStrictEqual(
        refused,
        new UnsupportedMediaType({
          reason: UnsupportedMediaReason.cases.UnusableSvg.make({
            kind: "radar",
            problem: SvgProblem.cases.HasScript.make({}),
          }),
        }),
      );
      assert.strictEqual(media.files.size, 0);

      const rows = yield* media.rows;
      assert.deepEqual(rows, []);
    }),
  );

  it.effect("records why a file was refused, down to the problem with an SVG", () =>
    withRecordedSpans((spans) =>
      Effect.gen(function* () {
        const media = yield* storedMedia;
        yield* uploadAs(media, {
          userId: Option.some("mapper"),
          roles: [mapper],
          kind: "radar",
          bytes: svg("<script>alert(1)</script>"),
        }).pipe(Effect.flip);

        const request = yield* Effect.fromOption(
          Array.findFirst(spans, ({ name }) => name === operations.uploadRequest),
        );
        assert.deepInclude(Record.fromEntries(request.attributes), {
          "media.rejection": "UnusableSvg",
          "media.svg_problem": "HasScript",
        });
      }),
    ),
  );

  it.effect("an upload whose connection drops counts as a closed request, not a crash", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const body = new ReadableStream<Uint8Array>({
        pull: (controller) => controller.error(new Error("Network connection lost.")),
      });
      const dropped = uploadRequest({ body, duplex: "half" } as RequestInit);

      const response = yield* respondToUpload(dropped, "mapLogo").pipe(
        Effect.provide(as(media, { userId: Option.some("mapper"), roles: [mapper] })),
      );

      assert.propertyVal(response, "status", 499);
      assert.strictEqual(media.files.size, 0);
    }),
  );

  it.effect("a storage failure keeps the code R2 puts at the end of its message", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const cause = new Error("put: The service is unavailable. Try again later. (10043)");
      const store = mediaStoreFromBucket({ ...media.bucket, put: () => Promise.reject(cause) });

      const failure = yield* Effect.flip(
        store.put("media/id", { bytes: webp(), contentType: "image/webp" }),
      );

      deepStrictEqual(
        failure,
        new MediaStoreError({ operation: operations.put, cause, code: "10043" }),
      );
    }),
  );

  it.effect("refuses SVG for anything but Radars", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;

      for (const kind of ["mapLogo", "grenadeLineupImage"] as const) {
        const rejected = yield* Effect.flip(
          uploadAs(media, {
            userId: Option.some("author"),
            roles: [mapper, author],
            kind,
            bytes: svg(),
          }),
        );
        deepStrictEqual(
          rejected,
          new UnsupportedMediaType({
            reason: UnsupportedMediaReason.cases.MediaTypeNotAllowed.make({
              kind,
              contentType: "image/svg+xml",
            }),
          }),
        );
      }
      assert.strictEqual(media.files.size, 0);
    }),
  );

  it.effect(
    "records an upload before storing its file, so a failed store still gets cleaned up",
    () =>
      Effect.gen(function* () {
        const media = yield* storedMedia;
        const cause = new Error("R2 is down");
        const failingStore = mediaStoreFromBucket({
          ...media.bucket,
          put: () => Promise.reject(cause),
        });

        const error = yield* upload(uploadOf(webp()), "mapLogo").pipe(
          Effect.provide(
            as(
              { ...media, store: failingStore },
              { userId: Option.some("mapper"), roles: [mapper] },
            ),
          ),
          Effect.flip,
        );
        deepStrictEqual(error, new MediaStoreError({ operation: operations.put, cause }));

        const [recorded] = yield* media.rows;
        assert.isDefined(recorded);

        yield* media.setUploadTime(MediaId.make(recorded.id), uploadedAt);
        yield* TestClock.setTime(twoDaysLater.getTime());
        const cleaned = yield* cleanUpUnusedMedia().pipe(
          Effect.provide(media.layer),
          Effect.provideService(MediaStore, media.store),
        );
        assert.strictEqual(cleaned, 1);

        const remaining = yield* media.rows;
        assert.deepEqual(remaining, []);
      }),
  );

  it.effect("takes Grenade Lineup images as WebP up to 2 MiB, and videos as MP4 up to 50 MiB", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const { grenadeLineupImage, grenadeLineupVideo } = mediaKindRules;
      assert.deepEqual(
        [grenadeLineupImage.maxBytes, grenadeLineupVideo.maxBytes],
        [2 * 1024 * 1024, 50 * 1024 * 1024],
      );
      const by = (input: UploadInput) =>
        uploadAs(media, { userId: Option.some("author"), ...input });

      const denied = yield* Effect.flip(
        by({ roles: [mapper], kind: "grenadeLineupImage", bytes: webp() }),
      );
      deepStrictEqual(denied, new UploadNotAllowed());
      const image = yield* by({ roles: [author], kind: "grenadeLineupImage", bytes: webp() });
      assert.isDefined(image.id);
      const wrongImageType = yield* Effect.flip(
        by({
          roles: [author],
          kind: "grenadeLineupImage",
          bytes: mp4(),
        }),
      );
      deepStrictEqual(
        wrongImageType,
        new UnsupportedMediaType({
          reason: UnsupportedMediaReason.cases.MediaTypeNotAllowed.make({
            kind: "grenadeLineupImage",
            contentType: "video/mp4",
          }),
        }),
      );
      const wrongVideoType = yield* Effect.flip(
        by({
          roles: [author],
          kind: "grenadeLineupVideo",
          bytes: webp(),
        }),
      );
      deepStrictEqual(
        wrongVideoType,
        new UnsupportedMediaType({
          reason: UnsupportedMediaReason.cases.MediaTypeNotAllowed.make({
            kind: "grenadeLineupVideo",
            contentType: "image/webp",
          }),
        }),
      );
      const video = yield* by({ roles: [author], kind: "grenadeLineupVideo", bytes: mp4() });
      assert.isDefined(video.id);
      const oversizedVideo = yield* Effect.flip(
        by({
          roles: [author],
          kind: "grenadeLineupVideo",
          bytes: mp4(grenadeLineupVideo.maxBytes + 1),
        }),
      );
      deepStrictEqual(oversizedVideo, new MediaTooLarge({ maxBytes: grenadeLineupVideo.maxBytes }));

      const types = Array.map([...media.files.values()], (file) => file.contentType);
      assert.deepEqual(types, ["image/webp", "video/mp4"]);
    }),
  );
});

describe("an upload's file", () => {
  const mebibyte = 1024 * 1024;
  const send = Effect.fnUntraced(function* (init: RequestInit, actor: Actor) {
    const media = yield* storedMedia;

    return yield* upload(uploadRequest(init), "mapLogo").pipe(
      Effect.provide(as(media, actor)),
      Effect.flip,
    );
  });

  it.effect("is not read before the session and Permission are checked", () =>
    Effect.gen(function* () {
      const { init, sent } = streamedBody({ chunk: webp(mebibyte), chunks: 100 });

      const signedOut = yield* send(init, { userId: Option.none() });
      deepStrictEqual(signedOut, new SignInRequired());
      assert.strictEqual(sent(), 0);

      const other = streamedBody({ chunk: webp(mebibyte), chunks: 100 });
      const denied = yield* send(other.init, { userId: Option.some("player") });
      deepStrictEqual(denied, new UploadNotAllowed());
      assert.strictEqual(other.sent(), 0);
    }),
  );

  it.effect("is not read when its declared size is over the limit", () =>
    Effect.gen(function* () {
      const { init, sent } = streamedBody({ chunk: webp(mebibyte), chunks: 100 });
      const headers = { "content-length": `${100 * mebibyte}` };

      const refused = yield* send(
        { ...init, headers },
        { userId: Option.some("mapper"), roles: [mapper] },
      );
      deepStrictEqual(refused, new MediaTooLarge({ maxBytes: mebibyte }));
      assert.strictEqual(sent(), 0);
    }),
  );

  it.effect("is read only up to the limit when its size is unknown or understated", () =>
    Effect.gen(function* () {
      for (const headers of [{}, { "content-length": "1000" }]) {
        const { init, sent } = streamedBody({ chunk: webp(mebibyte), chunks: 100 });
        const refused = yield* send(
          { ...init, headers },
          { userId: Option.some("mapper"), roles: [mapper] },
        );
        deepStrictEqual(refused, new MediaTooLarge({ maxBytes: mebibyte }));
        assert.isAtMost(sent(), 2);
      }
    }),
  );

  it.effect("is refused with a content type that a page on another site could send", () =>
    Effect.gen(function* () {
      const refused = yield* send(
        { body: webp(), headers: { "content-type": "text/plain" } },
        { userId: Option.some("mapper"), roles: [mapper] },
      );
      deepStrictEqual(
        refused,
        new UnsupportedMediaType({
          reason: UnsupportedMediaReason.cases.ContentTypeNotAllowed.make({ kind: "mapLogo" }),
        }),
      );
    }),
  );
});

describe("downloading media", () => {
  const downloadAs = (
    media: StoredMedia,
    { mediaId, ...actor }: Actor & { readonly mediaId: string },
  ) => Effect.provide(download(request, mediaId), as(media, actor));

  it.effect("shows an unused upload only to its uploader", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const id = yield* uploaded(media);
      const downloaded = yield* downloadAs(media, { userId: Option.some("mapper"), mediaId: id });
      const response = HttpServerResponse.toWeb(downloaded);
      assert.strictEqual(response.headers.get("content-type"), "image/webp");
      assert.strictEqual(response.headers.get("x-content-type-options"), "nosniff");
      const bytes = yield* Effect.tryPromise(() => response.arrayBuffer());
      assert.deepEqual(new Uint8Array(bytes), webp());

      const hidden = yield* Effect.flip(
        downloadAs(media, { userId: Option.some("owner"), mediaId: id }),
      );
      deepStrictEqual(hidden, new MediaNotFound());
    }),
  );

  it.effect("once used, shows it to Members its kind lets see it", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const id = yield* uploaded(media);
      yield* media.attach(id);

      const visible = yield* downloadAs(media, {
        userId: Option.some("player"),
        mediaId: id,
        roles: [viewer],
      });
      assert.isDefined(visible);

      const signedOut = yield* Effect.flip(
        downloadAs(media, { userId: Option.none(), mediaId: id }),
      );
      deepStrictEqual(signedOut, new SignInRequired());

      const denied = yield* Effect.flip(
        downloadAs(media, { userId: Option.some("player"), mediaId: id }),
      );
      deepStrictEqual(denied, new MediaNotFound());
      const invalid = yield* Effect.flip(
        downloadAs(media, {
          userId: Option.some("player"),
          mediaId: "../secrets",
          roles: [viewer],
        }),
      );
      deepStrictEqual(invalid, new MediaNotFound());
      const missing = yield* Effect.flip(
        downloadAs(media, {
          userId: Option.some("player"),
          mediaId: "00000000-0000-4000-8000-000000000001",
          roles: [viewer],
        }),
      );
      deepStrictEqual(missing, new MediaNotFound());
    }),
  );
});

describe("downloading parts of media", () => {
  const storedVideo = Effect.gen(function* () {
    const media = yield* storedMedia;
    const { id } = yield* Effect.provide(
      upload(uploadOf(rangeVideo()), "grenadeLineupVideo"),
      as(media, { userId: Option.some("author"), roles: [author] }),
    );

    return { media, id };
  });

  type RangeAnswer = () => Promise<ReadonlyArray<number>>;

  const bytesFromStorage =
    (bytes: ReadonlyArray<number>): RangeAnswer =>
    () =>
      Promise.resolve(bytes);

  const storeAnsweringRange = (media: StoredMedia, answer: RangeAnswer) => {
    const requested: unknown[] = [];
    const store = mediaStoreFromBucket({
      ...media.bucket,
      get: async (_key, options) => {
        requested.push(options?.range);
        const bytes = await answer();

        return {
          body: new Blob([Uint8Array.from(bytes)]).stream(),
          size: 100,
          httpEtag: '"etag"',
          httpMetadata: { contentType: "video/mp4" },
        };
      },
    });

    return { store, requested };
  };

  it.effect("keeps full and partial video responses private to the session", () =>
    Effect.gen(function* () {
      const { media, id } = yield* storedVideo;
      const bucket: MediaBucket = {
        ...media.bucket,
        head: () => Promise.reject(new Error("Unexpected metadata read")),
      };
      for (const { req, length, body } of [
        { req: request, length: 100, body: [...rangeVideo()] },
        { req: requestFor({ range: "bytes=0-1" }), length: 2, body: [0, 0] },
      ]) {
        const { store } = storeAnsweringRange({ ...media, bucket }, bytesFromStorage(body));
        const direct = as({ ...media, store }, { userId: Option.some("author"), roles: [author] });
        const downloaded = yield* Effect.provide(download(req, id), direct);
        const response = HttpServerResponse.toWeb(downloaded);
        assert.strictEqual(
          response.headers.get("cache-control"),
          "private, max-age=31536000, immutable",
        );
        assert.strictEqual(response.headers.get("vary"), "Cookie");
        assert.strictEqual(response.headers.get("accept-ranges"), "bytes");
        assert.strictEqual(response.headers.get("content-type"), "video/mp4");
        assert.strictEqual(response.headers.get("content-length"), globalThis.String(length));
        assert.strictEqual(response.headers.get("etag"), '"etag"');
      }
    }),
  );

  it.effect("rechecks the attached video's read Permission before serving another range", () =>
    Effect.gen(function* () {
      const { media, id } = yield* storedVideo;
      yield* media.attach(id);
      const reader: RoleGrant = { id: "readers", rank: 1, permissions: ["grenadeLineup.read"] };
      const { store } = storeAnsweringRange(media, bytesFromStorage([0, 0]));
      const first = yield* Effect.provide(
        download(requestFor({ range: "bytes=0-1" }), id),
        as({ ...media, store }, { userId: Option.some("author"), roles: [reader] }),
      );
      assert.strictEqual(first.status, 206);
      const revoked = as(
        {
          ...media,
          store: mediaStoreFromBucket({
            ...media.bucket,
            get: () => Promise.reject(new Error("Unexpected media read")),
            head: () => Promise.reject(new Error("Unexpected metadata read")),
          }),
        },
        { userId: Option.some("author"), roles: [viewer] },
      );
      for (const req of [
        request,
        requestFor({ range: "bytes=2-" }),
        requestFor({ range: "bytes=100-", ifRange: '"etag"' }),
      ]) {
        const error = yield* download(req, id).pipe(Effect.provide(revoked), Effect.flip);
        deepStrictEqual(error, new MediaNotFound());
      }
    }),
  );

  const downloadRange = Effect.fnUntraced(function* (headers: RangeHeaders, answer: RangeAnswer) {
    const { media, id } = yield* storedVideo;
    const { store, requested } = storeAnsweringRange(media, answer);
    const downloaded = yield* Effect.provide(
      download(requestFor(headers), id),
      as({ ...media, store }, { userId: Option.some("author"), roles: [author] }),
    );
    const response = HttpServerResponse.toWeb(downloaded);
    const bytes = yield* Effect.tryPromise(() => response.arrayBuffer());

    if (response.status === 416) {
      assert.strictEqual(response.headers.get("cache-control"), "private, no-store");
    }

    return {
      status: response.status,
      contentRange: response.headers.get("content-range"),
      body: [...new Uint8Array(bytes)],
      requested,
    };
  });

  it.effect("serves the bytes a video player asks for", () =>
    Effect.gen(function* () {
      for (const { range, requested, contentRange, body } of [
        {
          range: "bytes=10-13",
          requested: { offset: 10, length: 4 },
          contentRange: "bytes 10-13/100",
          body: [10, 11, 12, 13],
        },
        {
          range: "bytes=97-",
          requested: { offset: 97 },
          contentRange: "bytes 97-99/100",
          body: [97, 98, 99],
        },
        {
          range: "bytes=-2",
          requested: { suffix: 2 },
          contentRange: "bytes 98-99/100",
          body: [98, 99],
        },
        {
          range: "bytes=95-500",
          requested: { offset: 95, length: 406 },
          contentRange: "bytes 95-99/100",
          body: [95, 96, 97, 98, 99],
        },
      ]) {
        const part = yield* downloadRange({ range }, bytesFromStorage(body));
        assert.deepEqual(part, { status: 206, contentRange, body, requested: [requested] });
      }
    }),
  );

  it.effect("resumes only when If-Range matches the strong video ETag", () =>
    Effect.gen(function* () {
      const resumed = yield* downloadRange(
        { range: "Bytes=10-11", ifRange: '"etag"' },
        bytesFromStorage([10, 11]),
      );
      assert.deepEqual(resumed, {
        status: 206,
        contentRange: "bytes 10-11/100",
        body: [10, 11],
        requested: [{ offset: 10, length: 2 }],
      });
      for (const validator of ['"old"', 'W/"etag"']) {
        const whole = yield* downloadRange(
          { range: "bytes=10-", ifRange: validator },
          bytesFromStorage([...rangeVideo()]),
        );
        assert.deepEqual(whole, {
          status: 200,
          contentRange: null,
          body: [...rangeVideo()],
          requested: [undefined],
        });
      }
    }),
  );

  it.effect("answers a range past the end with 416, and ignores ranges it can't read", () =>
    Effect.gen(function* () {
      const refusedByStorage = () =>
        Promise.reject(new Error("Requested range cannot be satisfied (10039)"));
      for (const { range, requested } of [
        { range: "bytes=100-", requested: [{ offset: 100 }] },
        { range: "bytes=-0", requested: [] },
        {
          range: `bytes=${"9".repeat(400)}-`,
          requested: [{ offset: globalThis.Number.MAX_SAFE_INTEGER - 1 }],
        },
      ]) {
        const unsatisfiable = yield* downloadRange({ range }, refusedByStorage);
        assert.deepEqual(unsatisfiable, {
          status: 416,
          contentRange: "bytes */100",
          body: [],
          requested,
        });
      }
      for (const unreadable of ["bytes=0-1,5-6", "bytes=5-3", "items=0-1"]) {
        const whole = yield* downloadRange(
          { range: unreadable },
          bytesFromStorage([...rangeVideo()]),
        );
        assert.strictEqual(whole.status, 200);
        assert.deepEqual(whole.requested, [undefined]);
        assert.lengthOf(whole.body, 100);
      }
    }),
  );
});

describe("cleaning up media", () => {
  const cleanUp = (media: StoredMedia) =>
    cleanUpUnusedMedia().pipe(
      Effect.provide(media.layer),
      Effect.provideService(MediaStore, media.store),
    );

  it.effect("deletes uploads unused for a day, and keeps used ones", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const used = yield* uploaded(media);
      const abandoned = yield* uploaded(media, "radar");
      yield* media.attach(used);
      yield* media.setUploadTime(used, uploadedAt);
      yield* media.setUploadTime(abandoned, uploadedAt);

      yield* TestClock.setTime(uploadedAt.getTime());
      yield* TestClock.adjust("23 hours");
      const stillRecent = yield* cleanUp(media);
      assert.strictEqual(stillRecent, 0);

      const recent = yield* uploaded(media);
      const now = yield* DateTime.now;
      yield* media.setUploadTime(recent, DateTime.toDateUtc(now));
      yield* TestClock.adjust("2 hours");
      const expired = yield* cleanUp(media);
      assert.strictEqual(expired, 1);

      const rows = yield* media.rows;
      assert.sameMembers(
        Array.map(rows, (row) => row.id),
        [used, recent],
      );
      assert.strictEqual(media.files.has(mediaKeyOf(abandoned)), false);
      assert.strictEqual(media.files.has(mediaKeyOf(used)), true);
    }),
  );

  const accessDenied = new MediaStoreError({
    operation: operations.delete,
    cause: new Error("delete: Insufficient permissions for the requested operation. (10003)"),
    code: "10003",
  });

  const serviceUnavailable = new MediaStoreError({
    operation: operations.delete,
    cause: new Error("delete: Service is temporarily unavailable. (10043)"),
    code: "10043",
  });

  const expiredUpload = Effect.gen(function* () {
    const media = yield* storedMedia;
    const id = yield* uploaded(media);
    yield* media.setUploadTime(id, uploadedAt);
    yield* TestClock.setTime(twoDaysLater.getTime());

    return { media, id };
  });

  const expiredUploads = Effect.fnUntraced(function* (count: number) {
    const media = yield* storedMedia;
    const ids = Array.makeBy(count, (n) =>
      MediaId.make(`00000000-0000-4000-8000-${globalThis.String(n).padStart(12, "0")}`),
    );
    for (const id of ids) {
      media.files.set(mediaKeyOf(id), { bytes: webp(), contentType: "image/webp" });
    }
    yield* Effect.promise(() =>
      database
        .insert(mediaTable)
        .values(Array.map(ids, (id) => ({ id, kind: "mapLogo" as const, createdAt: uploadedAt }))),
    );
    yield* TestClock.setTime(twoDaysLater.getTime());

    return media;
  });

  it.effect(
    "keeps failed deletions pending and unattachable, without retrying permanent failures",
    () =>
      Effect.gen(function* () {
        const { media, id } = yield* expiredUpload;
        const deletion = Effect.all({ rows: media.rows, pending: media.pending });
        const context = yield* Effect.context<never>();
        const run = Effect.runPromiseWith(context);
        const recordedDuringDeletion: Effect.Success<typeof deletion>[] = [];

        const store = mediaStoreFromBucket({
          ...media.bucket,
          delete: async () => {
            const recorded = await run(deletion);
            recordedDuringDeletion.push(recorded);

            throw accessDenied.cause;
          },
        });

        const error = yield* Effect.flip(cleanUp({ ...media, store }));
        deepStrictEqual(error, accessDenied);
        assert.deepEqual(recordedDuringDeletion, [{ rows: [], pending: [id] }]);
        assert.strictEqual(media.files.has(mediaKeyOf(id)), true);

        const replayed = yield* cleanUp(media);
        assert.strictEqual(replayed, 1);

        const pending = yield* media.pending;
        assert.deepEqual(pending, []);
        assert.strictEqual(media.files.size, 0);
      }),
  );

  it.effect("retries a deletion that R2 refuses temporarily", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const id = MediaId.make("00000000-0000-4000-8000-000000000001");
      const layer = Layer.succeed(MediaRecords, {
        ...media.records,
        pendingDeletions: () => Effect.succeed([id]),
        forgetUnused: () => Effect.succeed([]),
        acknowledgeDeletion: (ids) => Effect.succeed(ids.length),
      });

      for (const code of ["10001", "10043", "10054", "10058"]) {
        const attempts: ReadonlyArray<string>[] = [];
        const store = mediaStoreFromBucket({
          ...media.bucket,
          delete: async (keys) => {
            attempts.push(keys);
            if (attempts.length === 1) {
              throw new Error(`delete: Try again. (${code})`);
            }
          },
        });

        const run = yield* cleanUp({ ...media, layer, store }).pipe(Effect.forkScoped);
        yield* TestClock.adjust("1 second");
        const deleted = yield* Fiber.join(run);
        assert.strictEqual(deleted, 1);
        assert.deepEqual(attempts, Array.replicate([mediaKeyOf(id)], 2));
      }
    }),
  );

  it.effect("bounds transient retries and fails the run, leaving the batch unacknowledged", () =>
    Effect.gen(function* () {
      const media = yield* storedMedia;
      const id = MediaId.make("00000000-0000-4000-8000-000000000001");
      const attempts: ReadonlyArray<string>[] = [];
      const unexpectedWrite = () => Effect.die(new Error("Unexpected write to the media records"));
      const layer = Layer.succeed(MediaRecords, {
        ...media.records,
        pendingDeletions: () => Effect.succeed([id]),
        forgetUnused: unexpectedWrite,
        acknowledgeDeletion: unexpectedWrite,
      });
      const store = mediaStoreFromBucket({
        ...media.bucket,
        delete: (keys) => {
          attempts.push(keys);

          return Promise.reject(serviceUnavailable.cause);
        },
      });

      const run = yield* cleanUp({ ...media, layer, store }).pipe(Effect.flip, Effect.forkScoped);
      yield* TestClock.adjust("1 second");
      const error = yield* Fiber.join(run);
      deepStrictEqual(error, serviceUnavailable);
      assert.deepEqual(attempts, Array.replicate([mediaKeyOf(id)], 4));
    }),
  );

  it.effect("replays an idempotent deletion after a failed acknowledgement", () =>
    Effect.gen(function* () {
      const { media, id } = yield* expiredUpload;
      const failure = new MediaRecordsError({
        operation: operations.acknowledgeDeletion,
        cause: new Error("offline"),
      });
      const layer = Layer.succeed(MediaRecords, {
        ...media.records,
        acknowledgeDeletion: () => Effect.fail(failure),
      });

      const error = yield* Effect.flip(cleanUp({ ...media, layer }));
      deepStrictEqual(error, failure);
      assert.strictEqual(media.files.size, 0);

      const unacknowledged = yield* media.pending;
      assert.deepEqual(unacknowledged, [id]);

      const retried = yield* cleanUp(media);
      assert.strictEqual(retried, 1);

      const repeated = yield* cleanUp(media);
      assert.strictEqual(repeated, 0);
    }),
  );

  it.effect("isolates a rejected key and still processes later pages and fresh uploads", () =>
    Effect.gen(function* () {
      const media = yield* expiredUploads(502);
      const enqueued = yield* media.records.forgetUnused(twoDaysLater, 501);
      const [rejected] = Array.sort(enqueued, Order.String);
      assert.isDefined(rejected);

      const attempts: number[] = [];
      const store = mediaStoreFromBucket({
        ...media.bucket,
        delete: (keys) => {
          attempts.push(keys.length);

          return keys.includes(mediaKeyOf(rejected))
            ? Promise.reject(accessDenied.cause)
            : media.bucket.delete(keys);
        },
      });

      const error = yield* Effect.flip(cleanUp({ ...media, store }));
      deepStrictEqual(error, accessDenied);
      assert.isAtMost(attempts.length, 21);

      const pending = yield* media.pending;
      assert.deepEqual(pending, [rejected]);
      assert.deepEqual([...media.files.keys()], [mediaKeyOf(rejected)]);

      const retried = yield* cleanUp(media);
      assert.strictEqual(retried, 1);
    }),
  );

  it.effect("works through any number of unused uploads", () =>
    Effect.gen(function* () {
      const media = yield* expiredUploads(1_200);
      const removed = yield* cleanUp(media);
      assert.strictEqual(removed, 1_200);
      assert.strictEqual(media.files.size, 0);
    }),
  );
});
