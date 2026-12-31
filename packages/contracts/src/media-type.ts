import { Array, Option, pipe, Schema } from "effect";

import { StoredType } from "./media.ts";

export const imageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageType = (typeof imageTypes)[number];

const videoTypes = ["video/mp4"] as const;
type VideoType = (typeof videoTypes)[number];

const ftypBox = { at: 4, is: [0x66, 0x74, 0x79, 0x70] };

const signatures: ReadonlyArray<{
  readonly type: ImageType | VideoType;
  readonly bytes: ReadonlyArray<{ readonly at: number; readonly is: ReadonlyArray<number> }>;
}> = [
  { type: "image/png", bytes: [{ at: 0, is: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }] },
  { type: "image/jpeg", bytes: [{ at: 0, is: [0xff, 0xd8, 0xff] }] },
  {
    type: "image/webp",
    bytes: [
      { at: 0, is: [0x52, 0x49, 0x46, 0x46] },
      { at: 8, is: [0x57, 0x45, 0x42, 0x50] },
    ],
  },
  { type: "video/mp4", bytes: [ftypBox] },
];

const isImageType = Schema.is(Schema.Literals(imageTypes));

const isVideoType = Schema.is(Schema.Literals(videoTypes));

const isStoredType = Schema.is(StoredType);

const typeOf = (bytes: Uint8Array): Option.Option<ImageType | VideoType> =>
  pipe(
    signatures,
    Array.findFirst((signature) =>
      Array.every(signature.bytes, ({ at, is }) =>
        Array.every(is, (byte, index) => bytes[at + index] === byte),
      ),
    ),
    Option.map((signature) => signature.type),
  );

export const imageTypeOf = (bytes: Uint8Array): Option.Option<ImageType> =>
  pipe(bytes, typeOf, Option.filter(isImageType));

export const videoTypeOf = (bytes: Uint8Array): Option.Option<VideoType> =>
  pipe(bytes, typeOf, Option.filter(isVideoType));

export const svgHeaderBytes = 4096;

const svgStart = /^\s*<(?:svg[\s:/>]|[?!][\s\S]*<svg[\s:/>])/;

export const isSvg = (bytes: Uint8Array): boolean =>
  svgStart.test(new TextDecoder().decode(bytes.subarray(0, svgHeaderBytes)));

export const storedTypeOf = (bytes: Uint8Array): Option.Option<StoredType> =>
  pipe(
    typeOf(bytes),
    Option.filter(isStoredType),
    Option.orElse(() => (isSvg(bytes) ? Option.some("image/svg+xml" as const) : Option.none())),
  );
