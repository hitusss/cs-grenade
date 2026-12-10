import { describe, expect, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";

import { mediaKindRules, type MediaKind } from "@cs-grenade/contracts/media";
import { resolveAccess, type RoleGrant } from "@cs-grenade/sync";

import { MemberAccess } from "../src/features/access/member-access.ts";
import { Auth } from "../src/features/auth/auth.ts";
import { cleanUpUnusedMedia } from "../src/features/media/clean-up.ts";
import { download, upload } from "../src/features/media/handlers.ts";
import { MediaRecords, type MediaRecord } from "../src/features/media/media-records.ts";
import { MediaStore, mediaKey, type MediaStoreService } from "../src/features/media/media-store.ts";

const webp = (size = 64) => {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  return bytes;
};
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const mapper: RoleGrant = { id: "mappers", rank: 1, permissions: ["map.update"] };
const viewer: RoleGrant = { id: "viewers", rank: 1, permissions: ["map.read"] };

const request = HttpServerRequest.fromWeb(new Request("http://server.test/api/media"));

/** R2 and the `media` table, kept in memory. */
const memoryMedia = () => {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const rows = new Map<string, MediaRecord & { readonly createdAt: number }>();
  const store: MediaStoreService = {
    put: (key, bytes, contentType) =>
      Effect.sync(() => void files.set(key, { bytes, contentType })),
    get: (key) =>
      Effect.sync(() =>
        Option.map(Option.fromNullishOr(files.get(key)), ({ bytes, contentType }) => ({
          body: new Response(bytes).body!,
          size: bytes.byteLength,
          etag: '"etag"',
          contentType,
        })),
      ),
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
    forgetUnused: (before, limit) =>
      Effect.sync(() => {
        const ids = [...rows.values()]
          .filter((row) => !row.attached && row.createdAt < before.getTime())
          .slice(0, limit)
          .map((row) => row.id);
        ids.forEach((id) => rows.delete(id));
        return ids;
      }),
  });
  /** What saving a Map with this media does. */
  const attach = (id: string) => rows.set(id, { ...rows.get(id)!, attached: true });
  return { files, rows, attach, layer: Layer.succeed(MediaRecords, records), store };
};

type MemoryMedia = ReturnType<typeof memoryMedia>;

const as = (userID: string | undefined, roles: ReadonlyArray<RoleGrant>, media: MemoryMedia) =>
  Layer.mergeAll(
    Layer.succeed(
      Auth,
      Auth.of({
        handler: () => Promise.reject(new Error("Not used by media")),
        userID: () => Effect.succeed(Option.fromNullishOr(userID)),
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

  it.effect("takes only the types its kind accepts", () =>
    Effect.gen(function* () {
      const media = memoryMedia();
      expect(yield* uploadAs("mapper", [mapper], "radar", png, media)).toBe("UnsupportedMediaType");
      expect(media.files.size).toBe(0);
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
      expect(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer()))).toEqual(webp());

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
      // Without View Maps, the logo looks like it doesn't exist.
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
