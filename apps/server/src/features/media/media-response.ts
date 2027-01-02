import type { Headers } from "effect/http";
import type { StoredMedia } from "./media-store.ts";

import { Effect, Option } from "effect";
import { HttpServerResponse } from "effect/http";

import { MediaNotFound } from "@cs-grenade/contracts/media";

import {
  needsRangeValidation,
  RangeRequest,
  rangeRequestOf,
  servedRangeOf,
} from "@/http/byte-range";
import { MediaStore } from "./media-store.ts";

const servingHeaders = {
  vary: "Cookie",
  "x-content-type-options": "nosniff",
  "accept-ranges": "bytes",
};

const svgHeaders = {
  "content-security-policy":
    "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:",
};

const mediaResponse = (
  media: StoredMedia,
  {
    requestedRange,
    defaultContentType,
  }: {
    readonly requestedRange: RangeRequest;
    readonly defaultContentType: Option.Option<string>;
  },
) => {
  const { body, size, etag } = media;
  const contentType = Option.orElse(media.contentType, () => defaultContentType);
  const range = servedRangeOf(requestedRange, size);
  const headers = {
    ...servingHeaders,
    ...(Option.contains(media.contentType, "image/svg+xml") ? svgHeaders : {}),
    "cache-control": "private, max-age=31536000, immutable",
    etag,
  };
  const options = Option.match(range, {
    onNone: () => ({ status: 200, contentLength: size, headers }),
    onSome: ({ offset, length }) => ({
      status: 206,
      contentLength: length,
      headers: { ...headers, "content-range": `bytes ${offset}-${offset + length - 1}/${size}` },
    }),
  });

  return HttpServerResponse.raw(body, {
    ...options,
    contentType: Option.getOrUndefined(contentType),
  });
};

const unsatisfiableResponse = ({ size }: { readonly size: number }) =>
  HttpServerResponse.empty({
    status: 416,
    headers: {
      ...servingHeaders,
      "cache-control": "private, no-store",
      "content-range": `bytes */${size}`,
    },
  });

const mediaInfo = Effect.fnUntraced(function* (key: string) {
  const store = yield* MediaStore;
  const info = yield* store.head(key);
  if (Option.isNone(info)) {
    return yield* new MediaNotFound();
  }

  return info.value;
});

export const serveMedia = Effect.fnUntraced(function* (
  headers: Headers.Headers,
  {
    key,
    defaultContentType,
  }: { readonly key: string; readonly defaultContentType: Option.Option<string> },
) {
  let wanted = rangeRequestOf(headers["range"]);
  const ifRange = headers["if-range"];
  if (needsRangeValidation(wanted, ifRange)) {
    const info = yield* mediaInfo(key);
    if (ifRange !== undefined && ifRange !== info.etag) {
      wanted = RangeRequest.Whole();
    } else {
      const range = servedRangeOf(wanted, info.size);
      if (Option.isSome(range) && range.value.length === 0) {
        return unsatisfiableResponse(info);
      }
    }
  }

  const store = yield* MediaStore;

  return yield* Effect.gen(function* () {
    const media = yield* store.get(key, wanted);
    if (Option.isNone(media)) {
      return yield* new MediaNotFound();
    }

    return mediaResponse(media.value, { requestedRange: wanted, defaultContentType });
  }).pipe(
    Effect.catchTag("RangeNotSatisfiable", () => Effect.map(mediaInfo(key), unsatisfiableResponse)),
  );
});
