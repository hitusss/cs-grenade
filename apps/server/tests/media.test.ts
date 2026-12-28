import { assert, describe, it } from "@effect/vitest";
import { deepStrictEqual } from "@effect/vitest/utils";
import { Array, Clock, Effect, Fiber, Layer, Option, Order, pipe } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { SignInRequired, UserId } from "@cs-grenade/contracts/auth";
import {
  MediaTooLarge,
  UploadNotAllowed,
  UnsupportedMediaReason,
  UnsupportedMediaType,
  MediaNotFound,
  mediaKindRules,
  SvgProblem,
  type MediaId,
  type MediaKind,
} from "@cs-grenade/contracts/media";
import { resolveAccess, type RoleGrant } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { cleanUpUnusedMedia } from "@/features/media/clean-up";
import { download, upload } from "@/features/media/handlers";
import { MediaRecords, MediaRecordsError, type MediaRecord } from "@/features/media/media-records";
import {
  MediaStore,
  MediaStoreError,
  mediaKey,
  mediaStoreFromBucket,
  type MediaBucket,
} from "@/features/media/media-store";
import { RangeRequest, servedRange } from "@/http/byte-range";
import { operations } from "@/telemetry-names";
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

const memoryMedia = () => {
  const files = new globalThis.Map<string, { bytes: Uint8Array; contentType: string }>();
  const pending = new globalThis.Set<MediaId>();
  const rows = new globalThis.Map<MediaId, MediaRecord & { readonly createdAt: number }>();
  const bucket: MediaBucket = {
    put: async (key, bytes, { httpMetadata }) => {
      files.set(key, { bytes, contentType: httpMetadata.contentType });
    },
    head: async (key) => {
      const file = files.get(key);
      if (!file) {
        return null;
      }

      return {
        size: file.bytes.byteLength,
        httpEtag: '"etag"',
        httpMetadata: { contentType: file.contentType },
      };
    },
    get: async (key, options) => {
      const file = files.get(key);
      if (!file) {
        return null;
      }

      const { bytes, contentType } = file;
      const size = bytes.byteLength;
      const range = options?.range;
      let body = bytes;
      if (range) {
        const requested = "suffix" in range ? RangeRequest.Last(range) : RangeRequest.From(range);
        if (RangeRequest.$is("From")(requested)) {
          assert.isTrue(globalThis.Number.isSafeInteger(requested.offset));
        }
        const requestedPart = servedRange(requested, size);
        const part = Option.getOrThrow(requestedPart);
        if (part.length === 0) {
          throw new Error("Requested range cannot be satisfied (10039)");
        }

        body = bytes.slice(part.offset, part.offset + part.length);
      }

      return {
        body: new Blob([Uint8Array.from(body)]).stream(),
        size,
        httpEtag: '"etag"',
        httpMetadata: { contentType },
      };
    },
    delete: async (keys) => {
      for (const key of keys) {
        files.delete(key);
      }
    },
  };
  const store = mediaStoreFromBucket(bucket);
  const records = MediaRecords.of({
    record: Effect.fnUntraced(function* ({ id, kind, uploadedById }) {
      const createdAt = yield* Clock.currentTimeMillis;
      rows.set(id, {
        id,
        kind,
        uploadedById: Option.some(uploadedById),
        attached: false,
        createdAt,
      });
    }),
    find: (id) => Effect.sync(() => Option.fromNullishOr(rows.get(id))),
    pendingDeletions: (after, limit) =>
      Effect.sync(() =>
        pipe(
          pending,
          Array.fromIterable,
          Array.sort(Order.String),
          Array.filter((id) => Option.isNone(after) || id > after.value),
          Array.take(limit),
        ),
      ),
    forgetUnused: (before, limit) =>
      Effect.sync(() => {
        const ids = pipe(
          rows.values(),
          Array.filter((row) => !row.attached && row.createdAt < before.getTime()),
          Array.take(limit),
          Array.map((row) => row.id),
        );

        for (const id of ids) {
          rows.delete(id);
          pending.add(id);
        }

        return ids;
      }),
    acknowledgeDeletion: (ids) =>
      Effect.sync(() => {
        const before = pending.size;
        for (const id of ids) {
          pending.delete(id);
        }

        return before - pending.size;
      }),
  });
  const attach = (id: MediaId) => {
    const row = rows.get(id);
    if (!row) {
      throw new Error(`Unknown media: ${id}`);
    }

    rows.set(id, {
      id,
      kind: row.kind,
      uploadedById: row.uploadedById,
      createdAt: row.createdAt,
      attached: true,
    });
  };

  return {
    bucket,
    files,
    rows,
    attach,
    pending,
    records,
    layer: Layer.succeed(MediaRecords, records),
    store,
  };
};

type MemoryMedia = ReturnType<typeof memoryMedia>;

interface Actor {
  readonly userID: string | undefined;
  readonly roles?: ReadonlyArray<RoleGrant>;
}

const as = (media: MemoryMedia, { userID, roles = [] }: Actor) =>
  Layer.mergeAll(
    Layer.succeed(
      Auth,
      Auth.of({
        handler: () => Promise.reject(new Error("Not used by media")),
        userID: () =>
          pipe(
            userID,
            Option.fromNullishOr,
            Option.map((id) => UserId.make(id)),
            Effect.succeed,
          ),
      }),
    ),
    Layer.succeed(
      MemberAccess,
      MemberAccess.of({
        load: (id) =>
          Effect.succeed(resolveAccess({ userID: id, ownerID: Option.some("owner"), roles })),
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

const uploadAs = (media: MemoryMedia, { userID, roles = [], kind, bytes }: Actor & UploadInput) =>
  Effect.provide(upload(uploadOf(bytes), kind), as(media, { userID, roles }));

const uploaded = (media: MemoryMedia, kind: MediaKind = "mapLogo") =>
  upload(uploadOf(webp()), kind).pipe(
    Effect.provide(as(media, { userID: "mapper", roles: [mapper] })),
    Effect.map(({ id }) => id),
  );

describe("uploading media", () => {
  it.effect("follows its kind's upload Permissions, and records who uploaded it", () =>
    Effect.gen(function* () {
      const media = memoryMedia();

      const signedOut = yield* Effect.flip(
        uploadAs(media, {
          userID: undefined,
          roles: [],
          kind: "mapLogo",
          bytes: webp(),
        }),
      );
      deepStrictEqual(signedOut, new SignInRequired());

      const denied = yield* Effect.flip(
        uploadAs(media, {
          userID: "player",
          roles: [],
          kind: "mapLogo",
          bytes: webp(),
        }),
      );
      deepStrictEqual(denied, new UploadNotAllowed());

      const accepted = yield* uploadAs(media, {
        userID: "mapper",
        roles: [mapper],
        kind: "mapLogo",
        bytes: webp(),
      });
      assert.isDefined(accepted.id);
      assert.strictEqual(media.rows.size, 1);

      const [row] = media.rows.values();
      assert.isDefined(row);
      assert.deepInclude(row, {
        kind: "mapLogo",
        uploadedById: Option.some(UserId.make("mapper")),
        attached: false,
      });
      assert.strictEqual(media.files.get(mediaKey(row.id))?.contentType, "image/webp");
    }),
  );

  it.effect("keeps a Radar's SVG as it is, and serves it so that no script in it can run", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const mapperServices = as(media, { userID: "mapper", roles: [mapper] });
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
      const media = memoryMedia();
      const refused = yield* Effect.flip(
        uploadAs(media, {
          userID: "mapper",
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
      assert.strictEqual(media.rows.size, 0);
    }),
  );

  it.effect("refuses SVG for anything but Radars", () =>
    Effect.gen(function* () {
      const media = memoryMedia();

      for (const kind of ["mapLogo", "grenadeLineupImage"] as const) {
        const rejected = yield* Effect.flip(
          uploadAs(media, {
            userID: "author",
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
        const media = memoryMedia();
        const cause = new Error("R2 is down");
        const failingStore = mediaStoreFromBucket({
          ...media.bucket,
          put: () => Promise.reject(cause),
        });

        const error = yield* upload(uploadOf(webp()), "mapLogo").pipe(
          Effect.provide(
            as({ ...media, store: failingStore }, { userID: "mapper", roles: [mapper] }),
          ),
          Effect.flip,
        );
        deepStrictEqual(error, new MediaStoreError({ operation: operations.put, cause }));
        assert.strictEqual(media.rows.size, 1);

        yield* TestClock.adjust("2 days");
        const cleaned = yield* cleanUpUnusedMedia().pipe(
          Effect.provide(media.layer),
          Effect.provideService(MediaStore, media.store),
        );
        assert.strictEqual(cleaned, 1);
        assert.strictEqual(media.rows.size, 0);
      }),
  );

  it.effect("takes Grenade Lineup images as WebP up to 2 MiB, and videos as MP4 up to 50 MiB", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const { grenadeLineupImage, grenadeLineupVideo } = mediaKindRules;
      assert.deepEqual(
        [grenadeLineupImage.maxBytes, grenadeLineupVideo.maxBytes],
        [2 * 1024 * 1024, 50 * 1024 * 1024],
      );
      const by = (input: UploadInput) => uploadAs(media, { userID: "author", ...input });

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
  const send = (init: RequestInit, actor: Actor) =>
    upload(uploadRequest(init), "mapLogo").pipe(
      Effect.provide(as(memoryMedia(), actor)),
      Effect.flip,
    );

  it.effect("is not read before the session and Permission are checked", () =>
    Effect.gen(function* () {
      const { init, sent } = streamedBody({ chunk: webp(mebibyte), chunks: 100 });

      const signedOut = yield* send(init, { userID: undefined });
      deepStrictEqual(signedOut, new SignInRequired());
      assert.strictEqual(sent(), 0);

      const other = streamedBody({ chunk: webp(mebibyte), chunks: 100 });
      const denied = yield* send(other.init, { userID: "player" });
      deepStrictEqual(denied, new UploadNotAllowed());
      assert.strictEqual(other.sent(), 0);
    }),
  );

  it.effect("is not read when its declared size is over the limit", () =>
    Effect.gen(function* () {
      const { init, sent } = streamedBody({ chunk: webp(mebibyte), chunks: 100 });
      const headers = { "content-length": `${100 * mebibyte}` };

      const refused = yield* send({ ...init, headers }, { userID: "mapper", roles: [mapper] });
      deepStrictEqual(refused, new MediaTooLarge({ maxBytes: mebibyte }));
      assert.strictEqual(sent(), 0);
    }),
  );

  it.effect("is read only up to the limit when its size is unknown or understated", () =>
    Effect.gen(function* () {
      for (const headers of [{}, { "content-length": "1000" }]) {
        const { init, sent } = streamedBody({ chunk: webp(mebibyte), chunks: 100 });
        const refused = yield* send({ ...init, headers }, { userID: "mapper", roles: [mapper] });
        deepStrictEqual(refused, new MediaTooLarge({ maxBytes: mebibyte }));
        assert.isAtMost(sent(), 2);
      }
    }),
  );

  it.effect("is refused with a content type that a page on another site could send", () =>
    Effect.gen(function* () {
      const refused = yield* send(
        { body: webp(), headers: { "content-type": "text/plain" } },
        { userID: "mapper", roles: [mapper] },
      );
      deepStrictEqual(refused, new UnsupportedMediaType({}));
    }),
  );
});

describe("downloading media", () => {
  const downloadAs = (
    media: MemoryMedia,
    { mediaId, ...actor }: Actor & { readonly mediaId: string },
  ) => Effect.provide(download(request, mediaId), as(media, actor));

  it.effect("shows an unused upload only to its uploader", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const id = yield* uploaded(media);
      const downloaded = yield* downloadAs(media, { userID: "mapper", mediaId: id });
      const response = HttpServerResponse.toWeb(downloaded);
      assert.strictEqual(response.headers.get("content-type"), "image/webp");
      assert.strictEqual(response.headers.get("x-content-type-options"), "nosniff");
      const bytes = yield* Effect.tryPromise(() => response.arrayBuffer());
      assert.deepEqual(new Uint8Array(bytes), webp());

      const hidden = yield* Effect.flip(downloadAs(media, { userID: "owner", mediaId: id }));
      deepStrictEqual(hidden, new MediaNotFound());
    }),
  );

  it.effect("once used, shows it to Members its kind lets see it", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const id = yield* uploaded(media);
      media.attach(id);

      const visible = yield* downloadAs(media, { userID: "player", mediaId: id, roles: [viewer] });
      assert.isDefined(visible);

      const signedOut = yield* Effect.flip(downloadAs(media, { userID: undefined, mediaId: id }));
      deepStrictEqual(signedOut, new SignInRequired());

      const denied = yield* Effect.flip(downloadAs(media, { userID: "player", mediaId: id }));
      deepStrictEqual(denied, new MediaNotFound());
      const invalid = yield* Effect.flip(
        downloadAs(media, { userID: "player", mediaId: "../secrets", roles: [viewer] }),
      );
      deepStrictEqual(invalid, new MediaNotFound());
      const missing = yield* Effect.flip(
        downloadAs(media, {
          userID: "player",
          mediaId: "00000000-0000-4000-8000-000000000001",
          roles: [viewer],
        }),
      );
      deepStrictEqual(missing, new MediaNotFound());
    }),
  );
});

describe("downloading parts of media", () => {
  const video = Effect.gen(function* () {
    const media = memoryMedia();
    const { id } = yield* Effect.provide(
      upload(uploadOf(rangeVideo()), "grenadeLineupVideo"),
      as(media, { userID: "author", roles: [author] }),
    );

    return { media, id };
  });

  it.effect("keeps full and partial video responses private to the session", () =>
    Effect.gen(function* () {
      const { media, id } = yield* video;
      const direct = as(
        {
          ...media,
          store: mediaStoreFromBucket({
            ...media.bucket,
            head: () => Promise.reject(new Error("Unexpected metadata read")),
          }),
        },
        { userID: "author", roles: [author] },
      );
      for (const [req, length] of [
        [request, 100],
        [requestFor({ range: "bytes=0-1" }), 2],
      ] as const) {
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
      const { media, id } = yield* video;
      media.attach(id);
      const reader: RoleGrant = { id: "readers", rank: 1, permissions: ["grenadeLineup.read"] };
      const first = yield* Effect.provide(
        download(requestFor({ range: "bytes=0-1" }), id),
        as(media, { userID: "author", roles: [reader] }),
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
        { userID: "author", roles: [viewer] },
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

  const downloadRange = Effect.fnUntraced(function* (headers: RangeHeaders) {
    const { media, id } = yield* video;
    const downloaded = yield* Effect.provide(
      download(requestFor(headers), id),
      as(media, { userID: "author", roles: [author] }),
    );
    const response = HttpServerResponse.toWeb(downloaded);
    const bytes = yield* Effect.tryPromise(() => response.arrayBuffer());
    const body = new Uint8Array(bytes);

    if (response.status === 416) {
      assert.strictEqual(response.headers.get("cache-control"), "private, no-store");
    }

    return {
      status: response.status,
      contentRange: response.headers.get("content-range"),
      body: [...body],
    };
  });

  it.effect("serves the bytes a video player asks for", () =>
    Effect.gen(function* () {
      const middle = yield* downloadRange({ range: "bytes=10-13" });
      assert.deepEqual(middle, {
        status: 206,
        contentRange: "bytes 10-13/100",
        body: [10, 11, 12, 13],
      });
      const tail = yield* downloadRange({ range: "bytes=97-" });
      assert.deepInclude(tail, {
        status: 206,
        contentRange: "bytes 97-99/100",
        body: [97, 98, 99],
      });
      const suffix = yield* downloadRange({ range: "bytes=-2" });
      assert.deepInclude(suffix, {
        contentRange: "bytes 98-99/100",
        body: [98, 99],
      });
      const clamped = yield* downloadRange({ range: "bytes=90-500" });
      assert.deepInclude(clamped, {
        contentRange: "bytes 90-99/100",
      });
    }),
  );

  it.effect("resumes only when If-Range matches the strong video ETag", () =>
    Effect.gen(function* () {
      const resumed = yield* downloadRange({ range: "Bytes=10-11", ifRange: '"etag"' });
      assert.deepInclude(resumed, {
        status: 206,
        body: [10, 11],
      });
      for (const validator of ['"old"', 'W/"etag"']) {
        const whole = yield* downloadRange({ range: "bytes=10-", ifRange: validator });
        assert.deepEqual(whole, {
          status: 200,
          contentRange: null,
          body: [...rangeVideo()],
        });
      }
    }),
  );

  it.effect("answers a range past the end with 416, and ignores ranges it can't read", () =>
    Effect.gen(function* () {
      for (const range of ["bytes=100-", "bytes=-0", `bytes=${"9".repeat(400)}-`]) {
        const unsatisfiable = yield* downloadRange({ range });
        assert.deepInclude(unsatisfiable, {
          status: 416,
          contentRange: "bytes */100",
          body: [],
        });
      }
      for (const unreadable of ["bytes=0-1,5-6", "bytes=5-3", "items=0-1"]) {
        const whole = yield* downloadRange({ range: unreadable });
        assert.strictEqual(whole.status, 200);
        assert.lengthOf(whole.body, 100);
      }
    }),
  );
});

describe("cleaning up media", () => {
  const cleanUp = (media: MemoryMedia) =>
    cleanUpUnusedMedia().pipe(
      Effect.provide(media.layer),
      Effect.provideService(MediaStore, media.store),
    );

  it.effect("deletes uploads unused for a day, and keeps used ones", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const used = yield* uploaded(media);
      const abandoned = yield* uploaded(media, "radar");
      media.attach(used);

      yield* TestClock.adjust("23 hours");
      const recent = yield* uploaded(media);
      const stillRecent = yield* cleanUp(media);
      assert.strictEqual(stillRecent, 0);

      yield* TestClock.adjust("2 hours");
      const expired = yield* cleanUp(media);
      assert.strictEqual(expired, 1);
      assert.sameMembers([...media.rows.keys()], [used, recent]);
      assert.strictEqual(media.files.has(mediaKey(abandoned)), false);
      assert.strictEqual(media.files.has(mediaKey(used)), true);
    }),
  );

  const expiredUpload = Effect.gen(function* () {
    const media = memoryMedia();
    const id = yield* uploaded(media);

    yield* TestClock.adjust("2 days");

    return { media, id };
  });

  it.effect(
    "keeps failed deletions pending and unattachable, without retrying permanent failures",
    () =>
      Effect.gen(function* () {
        const { media, id } = yield* expiredUpload;
        let attempts = 0;
        const failure = new MediaStoreError({
          operation: operations.delete,
          cause: { status: 403 },
        });

        const store = mediaStoreFromBucket({
          ...media.bucket,
          delete: () => {
            attempts++;
            assert.strictEqual(media.rows.has(id), false);
            assert.strictEqual(media.pending.has(id), true);

            return Promise.reject(failure.cause);
          },
        });

        const error = yield* Effect.flip(cleanUp({ ...media, store }));
        deepStrictEqual(error, failure);
        assert.strictEqual(attempts, 1);
        assert.throws(() => media.attach(id), "Unknown media");
        assert.strictEqual(media.files.has(mediaKey(id)), true);

        const replayed = yield* cleanUp(media);
        assert.strictEqual(replayed, 1);
        assert.strictEqual(media.pending.size, 0);
        assert.strictEqual(media.files.size, 0);
      }),
  );

  it.effect("bounds transient retries and resumes the same batch on a later run", () =>
    Effect.gen(function* () {
      const { media, id } = yield* expiredUpload;
      const attempts: ReadonlyArray<string>[] = [];
      const failure = new MediaStoreError({ operation: operations.delete, cause: { status: 503 } });

      const store = mediaStoreFromBucket({
        ...media.bucket,
        delete: (keys) => {
          attempts.push(keys);

          return Promise.reject(failure.cause);
        },
      });

      const run = yield* cleanUp({ ...media, store }).pipe(Effect.flip, Effect.forkScoped);
      yield* TestClock.adjust("1 second");
      const error = yield* Fiber.join(run);
      deepStrictEqual(error, failure);
      assert.deepEqual(attempts, Array.replicate([mediaKey(id)], 4));
      assert.deepEqual([...media.pending], [id]);

      const replayed = yield* cleanUp(media);
      assert.strictEqual(replayed, 1);
      assert.strictEqual(media.files.size, 0);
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
      assert.deepEqual([...media.pending], [id]);

      const retried = yield* cleanUp(media);
      assert.strictEqual(retried, 1);

      const repeated = yield* cleanUp(media);
      assert.strictEqual(repeated, 0);
      assert.strictEqual(media.pending.size, 0);
    }),
  );

  it.effect("isolates a rejected key and still processes later pages and fresh uploads", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      for (let n = 0; n < 502; n++) {
        yield* uploaded(media);
      }

      yield* TestClock.adjust("2 days");
      const now = yield* Clock.currentTimeMillis;
      yield* media.records.forgetUnused(new Date(now), 501);

      const [rejected] = Array.sort(media.pending, Order.String);
      assert.isDefined(rejected);

      const failure = new MediaStoreError({ operation: operations.delete, cause: { status: 403 } });
      const attempts: number[] = [];
      const store = mediaStoreFromBucket({
        ...media.bucket,
        delete: (keys) => {
          attempts.push(keys.length);

          return keys.includes(mediaKey(rejected))
            ? Promise.reject(failure.cause)
            : media.bucket.delete(keys);
        },
      });

      const error = yield* Effect.flip(cleanUp({ ...media, store }));
      deepStrictEqual(error, failure);
      assert.isAtMost(attempts.length, 21);
      assert.deepEqual([...media.pending], [rejected]);
      assert.deepEqual([...media.files.keys()], [mediaKey(rejected)]);

      const retried = yield* cleanUp(media);
      assert.strictEqual(retried, 1);
    }),
  );

  it.effect("works through any number of unused uploads", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      for (let n = 0; n < 1_200; n++) {
        yield* uploaded(media);
      }

      yield* TestClock.adjust("2 days");
      const removed = yield* cleanUp(media);
      assert.strictEqual(removed, 1_200);
      assert.strictEqual(media.files.size, 0);
    }),
  );
});
