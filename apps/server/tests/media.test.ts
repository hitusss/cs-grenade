import { describe, expect, it } from "@effect/vitest";
import { Clock, Effect, Fiber, Layer, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { UserId } from "@cs-grenade/contracts/auth";
import { mediaKindRules, type MediaId, type MediaKind } from "@cs-grenade/contracts/media";
import { resolveAccess, type RoleGrant } from "@cs-grenade/sync";

import { MemberAccess } from "@/features/access/member-access";
import { Auth } from "@/features/auth/auth";
import { servedRange } from "@/features/media/byte-range";
import { cleanUpUnusedMedia } from "@/features/media/clean-up";
import { download, upload } from "@/features/media/handlers";
import { MediaRecords, MediaRecordsError, type MediaRecord } from "@/features/media/media-records";
import {
  MediaStore,
  MediaStoreError,
  mediaKey,
  RangeNotSatisfiable,
  type MediaStoreService,
} from "@/features/media/media-store";
import { operations } from "@/telemetry-names";

const webp = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  return bytes;
};
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const mp4 = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70], 0);
  return bytes;
};

const rangeVideo = () => {
  const video = mp4(100);
  for (let index = 8; index < video.length; index++) video[index] = index;
  return video;
};

const mapper: RoleGrant = { id: "mappers", rank: 1, permissions: ["map.update"] };
const viewer: RoleGrant = { id: "viewers", rank: 1, permissions: ["map.read"] };
const author: RoleGrant = { id: "authors", rank: 1, permissions: ["grenadeLineup.create"] };

const request = HttpServerRequest.fromWeb(new Request("http://server.test/api/media"));
const requestFor = (range: string, ifRange?: string) => {
  const headers = new Headers({ range });
  if (ifRange !== undefined) headers.set("if-range", ifRange);
  return HttpServerRequest.fromWeb(new Request("http://server.test/api/media", { headers }));
};

const memoryMedia = () => {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const pending = new Set<MediaId>();
  const rows = new Map<MediaId, MediaRecord & { readonly createdAt: number }>();
  const store: MediaStoreService = {
    put: (key, bytes, contentType) =>
      Effect.sync(() => void files.set(key, { bytes, contentType })),
    head: (key) =>
      Effect.sync(() =>
        Option.map(Option.fromNullishOr(files.get(key)), ({ bytes, contentType }) => ({
          size: bytes.byteLength,
          etag: '"etag"',
          contentType,
        })),
      ),
    // Like R2, which refuses a range starting past the end.
    get: (key, range) =>
      Effect.suspend(() => {
        const file = files.get(key);
        if (file === undefined) return Effect.succeedNone;
        const { bytes, contentType } = file;
        const size = bytes.byteLength;
        if (range._tag === "From") expect(Number.isSafeInteger(range.offset)).toBe(true);
        if (
          (range._tag === "From" && range.offset >= size) ||
          (range._tag === "Last" && size === 0)
        ) {
          return Effect.fail(new RangeNotSatisfiable());
        }
        const part = servedRange(range, size);
        return Effect.succeedSome({
          body: new Response(
            part === undefined ? bytes : bytes.slice(part.offset, part.offset + part.length),
          ).body!,
          size,
          etag: '"etag"',
          contentType,
        });
      }),
    delete: (keys) => Effect.sync(() => keys.forEach((key) => files.delete(key))),
  };
  const records = MediaRecords.of({
    record: (upload) =>
      Clock.currentTimeMillis.pipe(
        Effect.map(
          (createdAt) => void rows.set(upload.id, { ...upload, attached: false, createdAt }),
        ),
      ),
    find: (id) => Effect.sync(() => Option.fromNullishOr(rows.get(id))),
    pendingDeletions: (after, limit) =>
      Effect.sync(() =>
        [...pending]
          .sort()
          .filter((id) => after === undefined || id > after)
          .slice(0, limit),
      ),
    forgetUnused: (before, limit) =>
      Effect.sync(() => {
        const ids = [...rows.values()]
          .filter((row) => !row.attached && row.createdAt < before.getTime())
          .slice(0, limit)
          .map((row) => row.id);
        for (const id of ids) {
          rows.delete(id);
          pending.add(id);
        }
        return ids;
      }),
    acknowledgeDeletion: (ids) => Effect.sync(() => ids.filter((id) => pending.delete(id)).length),
  });
  const attach = (id: MediaId) => {
    const row = rows.get(id);
    if (!row) throw new Error(`Unknown media: ${id}`);
    rows.set(id, {
      id: row.id,
      kind: row.kind,
      uploadedById: row.uploadedById,
      createdAt: row.createdAt,
      attached: true,
    });
  };
  return {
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

const as = (userID: string | undefined, roles: ReadonlyArray<RoleGrant>, media: MemoryMedia) =>
  Layer.mergeAll(
    Layer.succeed(
      Auth,
      Auth.of({
        handler: () => Promise.reject(new Error("Not used by media")),
        userID: () =>
          Effect.succeed(Option.map(Option.fromNullishOr(userID), (id) => UserId.make(id))),
      }),
    ),
    Layer.succeed(
      MemberAccess,
      MemberAccess.of({
        load: (id) => Effect.succeed(resolveAccess({ userID: id, ownerID: "owner", roles })),
      }),
    ),
    media.layer,
    Layer.succeed(MediaStore, media.store),
  );

const uploadAs = (
  userID: string | undefined,
  roles: ReadonlyArray<RoleGrant>,
  kind: MediaKind,
  bytes: Uint8Array,
  media: MemoryMedia,
) =>
  upload(request, kind, bytes).pipe(
    Effect.provide(as(userID, roles, media)),
    Effect.flip,
    Effect.map((error) => error._tag),
    Effect.orElseSucceed(() => "Uploaded"),
  );

const uploaded = (media: MemoryMedia, kind: MediaKind = "mapLogo") =>
  upload(request, kind, webp()).pipe(
    Effect.provide(as("mapper", [mapper], media)),
    Effect.map(({ id }) => id),
  );

describe("uploading media", () => {
  it.effect("follows its kind's upload Permissions, and records who uploaded it", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      expect(yield* uploadAs(undefined, [], "mapLogo", webp(), media)).toBe("SignInRequired");
      expect(yield* uploadAs("player", [], "mapLogo", webp(), media)).toBe("UploadNotAllowed");
      expect(yield* uploadAs("mapper", [mapper], "mapLogo", webp(), media)).toBe("Uploaded");
      expect([...media.rows.values()]).toMatchObject([
        { kind: "mapLogo", uploadedById: "mapper", attached: false },
      ]);
      const [id] = media.rows.keys();
      expect(media.files.get(mediaKey(id!))?.contentType).toBe("image/webp");
    }),
  );

  it.effect(
    "gives every upload its own id, even of the same bytes, so a Media id never changes bytes",
    () =>
      Effect.gen(function* () {
        const media = memoryMedia();
        const first = yield* uploaded(media);
        const second = yield* uploaded(media);
        expect(first).not.toBe(second);
        expect(media.files.size).toBe(2);
      }),
  );

  it.effect("takes only the types its kind accepts", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      expect(yield* uploadAs("mapper", [mapper], "radar", png, media)).toBe("UnsupportedMediaType");
      expect(media.files.size).toBe(0);
      expect(media.rows.size).toBe(0);
    }),
  );

  it.effect("refuses SVG, since it can carry scripts", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const svg = new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      );
      for (const kind of ["mapLogo", "radar", "grenadeLineupImage"] as const) {
        expect(yield* uploadAs("author", [mapper, author], kind, svg, media)).toBe(
          "UnsupportedMediaType",
        );
      }
      expect(media.files.size).toBe(0);
    }),
  );

  it.effect(
    "records an upload before storing its file, so a failed store still gets cleaned up",
    () =>
      Effect.gen(function* () {
        const media = memoryMedia();
        const failingStore: MediaStoreService = {
          ...media.store,
          put: () => Effect.die(new Error("R2 is down")),
        };
        const exit = yield* upload(request, "mapLogo", webp()).pipe(
          Effect.provide(as("mapper", [mapper], { ...media, store: failingStore })),
          Effect.exit,
        );
        expect(exit._tag).toBe("Failure");
        expect(media.rows.size).toBe(1);
        yield* TestClock.adjust("2 days");
        expect(
          yield* cleanUpUnusedMedia().pipe(
            Effect.provide(media.layer),
            Effect.provideService(MediaStore, media.store),
          ),
        ).toBe(1);
        expect(media.rows.size).toBe(0);
      }),
  );

  it.effect("limits each kind to its size: logos to 1 MiB and Radars to 10 MiB", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const upTo = (kind: MediaKind, size: number) =>
        uploadAs("mapper", [mapper], kind, webp(size), media);
      const { mapLogo, radar } = mediaKindRules;
      expect([mapLogo.maxBytes, radar.maxBytes]).toEqual([1024 * 1024, 10 * 1024 * 1024]);
      expect(yield* upTo("mapLogo", mapLogo.maxBytes)).toBe("Uploaded");
      expect(yield* upTo("mapLogo", mapLogo.maxBytes + 1)).toBe("MediaTooLarge");
      expect(yield* upTo("radar", mapLogo.maxBytes + 1)).toBe("Uploaded");
      expect(yield* upTo("radar", radar.maxBytes + 1)).toBe("MediaTooLarge");
    }),
  );

  it.effect("takes Grenade Lineup images as WebP up to 2 MiB, and videos as MP4 up to 50 MiB", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const { grenadeLineupImage, grenadeLineupVideo } = mediaKindRules;
      expect([grenadeLineupImage.maxBytes, grenadeLineupVideo.maxBytes]).toEqual([
        2 * 1024 * 1024,
        50 * 1024 * 1024,
      ]);
      const by = (roles: ReadonlyArray<RoleGrant>, kind: MediaKind, bytes: Uint8Array) =>
        uploadAs("author", roles, kind, bytes, media);
      expect(yield* by([mapper], "grenadeLineupImage", webp())).toBe("UploadNotAllowed");
      expect(yield* by([author], "grenadeLineupImage", webp())).toBe("Uploaded");
      expect(yield* by([author], "grenadeLineupImage", mp4())).toBe("UnsupportedMediaType");
      expect(yield* by([author], "grenadeLineupVideo", webp())).toBe("UnsupportedMediaType");
      expect(yield* by([author], "grenadeLineupVideo", mp4())).toBe("Uploaded");
      expect(yield* by([author], "grenadeLineupVideo", mp4(grenadeLineupVideo.maxBytes + 1))).toBe(
        "MediaTooLarge",
      );
      const types = [...media.files.values()].map((file) => file.contentType);
      expect(types).toEqual(["image/webp", "video/mp4"]);
    }),
  );
});

describe("downloading media", () => {
  const downloadAs = (
    media: MemoryMedia,
    userID: string | undefined,
    mediaId: string,
    roles: ReadonlyArray<RoleGrant> = [],
  ) => download(request, mediaId).pipe(Effect.provide(as(userID, roles, media)));

  const failure = (effect: Effect.Effect<unknown, { readonly _tag: string }>) =>
    effect.pipe(
      Effect.flip,
      Effect.map((error) => error._tag),
    );

  it.effect("shows an unused upload only to its uploader", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const id = yield* uploaded(media);
      const response = HttpServerResponse.toWeb(yield* downloadAs(media, "mapper", id));
      expect(response.headers.get("content-type")).toBe("image/webp");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(new Uint8Array(yield* Effect.tryPromise(() => response.arrayBuffer()))).toEqual(
        webp(),
      );

      expect(yield* failure(downloadAs(media, "owner", id))).toBe("MediaNotFound");
    }),
  );

  it.effect("once used, shows it to Members its kind lets see it", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      const id = yield* uploaded(media);
      media.attach(id);

      expect(yield* downloadAs(media, "player", id, [viewer])).toBeDefined();
      expect(yield* failure(downloadAs(media, undefined, id))).toBe("SignInRequired");
      expect(yield* failure(downloadAs(media, "player", id))).toBe("MediaNotFound");
      expect(yield* failure(downloadAs(media, "player", "../secrets", [viewer]))).toBe(
        "MediaNotFound",
      );
      expect(yield* failure(downloadAs(media, "player", crypto.randomUUID(), [viewer]))).toBe(
        "MediaNotFound",
      );
    }),
  );
});

describe("downloading parts of media", () => {
  const video = Effect.gen(function* () {
    const media = memoryMedia();
    const { id } = yield* upload(request, "grenadeLineupVideo", rangeVideo()).pipe(
      Effect.provide(as("author", [author], media)),
    );
    return { media, id };
  });

  it.effect("keeps full and partial video responses private to the session", () =>
    Effect.gen(function* () {
      const { media, id } = yield* video;
      const direct = as("author", [author], {
        ...media,
        store: { ...media.store, head: () => Effect.die("Unexpected metadata read") },
      });
      for (const [req, length] of [
        [request, 100],
        [requestFor("bytes=0-1"), 2],
      ] as const) {
        const response = HttpServerResponse.toWeb(
          yield* download(req, id).pipe(Effect.provide(direct)),
        );
        expect(response.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
        expect(response.headers.get("vary")).toBe("Cookie");
        expect(response.headers.get("accept-ranges")).toBe("bytes");
        expect(response.headers.get("content-type")).toBe("video/mp4");
        expect(response.headers.get("content-length")).toBe(String(length));
        expect(response.headers.get("etag")).toBe('"etag"');
      }
    }),
  );

  it.effect("rechecks the attached video's read Permission before serving another range", () =>
    Effect.gen(function* () {
      const { media, id } = yield* video;
      media.attach(id);
      const reader: RoleGrant = { id: "readers", rank: 1, permissions: ["grenadeLineup.read"] };
      const first = yield* download(requestFor("bytes=0-1"), id).pipe(
        Effect.provide(as("author", [reader], media)),
      );
      expect(first.status).toBe(206);
      const revoked = as("author", [viewer], {
        ...media,
        store: {
          ...media.store,
          get: () => Effect.die("Unexpected media read"),
          head: () => Effect.die("Unexpected metadata read"),
        },
      });
      for (const req of [request, requestFor("bytes=2-"), requestFor("bytes=100-", '"etag"')]) {
        const error = yield* download(req, id).pipe(Effect.provide(revoked), Effect.flip);
        expect(error._tag).toBe("MediaNotFound");
      }
    }),
  );

  const downloadRange = (range: string, ifRange?: string) =>
    Effect.gen(function* () {
      const { media, id } = yield* video;
      const response = HttpServerResponse.toWeb(
        yield* download(requestFor(range, ifRange), id).pipe(
          Effect.provide(as("author", [author], media)),
        ),
      );
      const body = new Uint8Array(yield* Effect.tryPromise(() => response.arrayBuffer()));
      if (response.status === 416)
        expect(response.headers.get("cache-control")).toBe("private, no-store");
      return {
        status: response.status,
        contentRange: response.headers.get("content-range"),
        body: [...body],
      };
    });

  it.effect("serves the bytes a video player asks for", () =>
    Effect.gen(function* () {
      expect(yield* downloadRange("bytes=10-13")).toEqual({
        status: 206,
        contentRange: "bytes 10-13/100",
        body: [10, 11, 12, 13],
      });
      expect(yield* downloadRange("bytes=97-")).toMatchObject({
        status: 206,
        contentRange: "bytes 97-99/100",
        body: [97, 98, 99],
      });
      expect(yield* downloadRange("bytes=-2")).toMatchObject({
        contentRange: "bytes 98-99/100",
        body: [98, 99],
      });
      expect(yield* downloadRange("bytes=90-500")).toMatchObject({
        contentRange: "bytes 90-99/100",
      });
    }),
  );

  it.effect("resumes only when If-Range matches the strong video ETag", () =>
    Effect.gen(function* () {
      expect(yield* downloadRange("Bytes=10-11", '"etag"')).toMatchObject({
        status: 206,
        body: [10, 11],
      });
      for (const validator of ['"old"', 'W/"etag"']) {
        expect(yield* downloadRange("bytes=10-", validator)).toEqual({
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
        expect(yield* downloadRange(range)).toMatchObject({
          status: 416,
          contentRange: "bytes */100",
          body: [],
        });
      }
      for (const unreadable of ["bytes=0-1,5-6", "bytes=5-3", "items=0-1"]) {
        const whole = yield* downloadRange(unreadable);
        expect(whole.status).toBe(200);
        expect(whole.body).toHaveLength(100);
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
      expect(yield* cleanUp(media)).toBe(0);

      yield* TestClock.adjust("2 hours");
      expect(yield* cleanUp(media)).toBe(1);
      expect([...media.rows.keys()].sort()).toEqual([used, recent].sort());
      expect(media.files.has(mediaKey(abandoned))).toBe(false);
      expect(media.files.has(mediaKey(used))).toBe(true);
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
        const error = yield* cleanUp({
          ...media,
          store: {
            ...media.store,
            delete: () =>
              Effect.suspend(() => {
                attempts++;
                expect(media.rows.has(id)).toBe(false);
                expect(media.pending.has(id)).toBe(true);
                return Effect.fail(failure);
              }),
          },
        }).pipe(Effect.flip);
        expect(error).toBe(failure);
        expect(attempts).toBe(1);
        expect(() => media.attach(id)).toThrow("Unknown media");
        expect(media.files.has(mediaKey(id))).toBe(true);
        expect(yield* cleanUp(media)).toBe(1);
        expect(media.pending.size).toBe(0);
        expect(media.files.size).toBe(0);
      }),
  );

  it.effect("bounds transient retries and resumes the same batch on a later run", () =>
    Effect.gen(function* () {
      const { media, id } = yield* expiredUpload;
      const attempts: Array<ReadonlyArray<string>> = [];
      const failure = new MediaStoreError({ operation: operations.delete, cause: { status: 503 } });
      const run = yield* cleanUp({
        ...media,
        store: {
          ...media.store,
          delete: (keys) =>
            Effect.suspend(() => {
              attempts.push(keys);
              return Effect.fail(failure);
            }),
        },
      }).pipe(Effect.flip, Effect.forkScoped);
      yield* TestClock.adjust("1 second");
      expect(yield* Fiber.join(run)).toBe(failure);
      expect(attempts).toEqual(Array(4).fill([mediaKey(id)]));
      expect([...media.pending]).toEqual([id]);
      expect(yield* cleanUp(media)).toBe(1);
      expect(media.files.size).toBe(0);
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
      expect(yield* cleanUp({ ...media, layer }).pipe(Effect.flip)).toBe(failure);
      expect(media.files.size).toBe(0);
      expect([...media.pending]).toEqual([id]);
      expect(yield* cleanUp(media)).toBe(1);
      expect(yield* cleanUp(media)).toBe(0);
      expect(media.pending.size).toBe(0);
    }),
  );

  it.effect("isolates a rejected key and still processes later pages and fresh uploads", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      for (let n = 0; n < 502; n++) yield* uploaded(media);
      yield* TestClock.adjust("2 days");
      yield* media.records.forgetUnused(new Date(1), 501);
      const [rejected] = [...media.pending].sort();
      if (!rejected) throw new Error("Expected a pending upload");
      const failure = new MediaStoreError({ operation: operations.delete, cause: { status: 403 } });
      const attempts: number[] = [];
      const store: MediaStoreService = {
        ...media.store,
        delete: (keys) => {
          attempts.push(keys.length);
          return keys.includes(mediaKey(rejected))
            ? Effect.fail(failure)
            : media.store.delete(keys);
        },
      };
      expect(yield* cleanUp({ ...media, store }).pipe(Effect.flip)).toBe(failure);
      expect(attempts.length).toBeLessThanOrEqual(21);
      expect([...media.pending]).toEqual([rejected]);
      expect([...media.files.keys()]).toEqual([mediaKey(rejected)]);
      expect(yield* cleanUp(media)).toBe(1);
    }),
  );

  it.effect("works through any number of unused uploads", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      for (let n = 0; n < 1_200; n++) yield* uploaded(media);
      yield* TestClock.adjust("2 days");
      expect(yield* cleanUp(media)).toBe(1_200);
      expect(media.files.size).toBe(0);
    }),
  );
});
