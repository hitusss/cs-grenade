import * as Data from "effect/Data";

/** A part of a file: `length` bytes from `offset`. */
export interface ByteRange {
  readonly offset: number;
  readonly length: number;
}

/**
 * What a `Range` header asks for, before the file's size is known, so the file and its
 * size can be read at once. R2 takes `From` and `Last` as they are.
 */
export type RangeRequest = Data.TaggedEnum<{
  Whole: {};
  /** From `offset` to the end, or `length` bytes at most. */
  From: { readonly offset: number; readonly length?: number };
  /** The last `suffix` bytes. */
  Last: { readonly suffix: number };
}>;

export const RangeRequest = Data.taggedEnum<RangeRequest>();

const single = /^bytes=(\d*)-(\d*)$/;

/**
 * What a `Range` header asks for. Browsers ask for parts of videos to start playing and
 * to seek. Only single ranges are served; a header asking for several, or one that
 * can't be read, gets the whole file, as HTTP allows.
 */
export const rangeRequestOf = (header: string | undefined): RangeRequest => {
  const [, from = "", to = ""] = header?.trim().match(single) ?? [];
  if (from === "") {
    const suffix = Number(to);
    return to === "" || suffix === 0 ? RangeRequest.Whole() : RangeRequest.Last({ suffix });
  }
  const offset = Number(from);
  if (to === "") return RangeRequest.From({ offset });
  const last = Number(to);
  return last < offset
    ? RangeRequest.Whole()
    : RangeRequest.From({ offset, length: last - offset + 1 });
};

/**
 * The bytes served for `request` from a file of `size` bytes, or `undefined` for the
 * whole file. R2 refuses a range starting past the end, so it's never asked for here.
 */
export const servedRange = (request: RangeRequest, size: number): ByteRange | undefined =>
  RangeRequest.$match(request, {
    Whole: () => undefined,
    From: ({ offset, length = Number.POSITIVE_INFINITY }) => ({
      offset,
      length: Math.max(0, Math.min(length, size - offset)),
    }),
    Last: ({ suffix }) => {
      const length = Math.min(suffix, size);
      return { offset: size - length, length };
    },
  });
