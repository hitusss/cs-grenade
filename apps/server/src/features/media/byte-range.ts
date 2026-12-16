import { Data } from "effect";

export interface ByteRange {
  readonly offset: number;
  readonly length: number;
}

export type RangeRequest = Data.TaggedEnum<{
  Whole: {};
  From: { readonly offset: number; readonly length?: number };
  Last: { readonly suffix: number };
}>;

export const RangeRequest = Data.taggedEnum<RangeRequest>();

const single = /^bytes=(\d*)-(\d*)$/i;

const bytePosition = (digits: string) => Math.min(Number(digits), Number.MAX_SAFE_INTEGER - 1);

export const rangeRequestOf = (header: string | undefined): RangeRequest => {
  const [, from = "", to = ""] = header?.trim().match(single) ?? [];
  if (from === "") {
    return to === "" ? RangeRequest.Whole() : RangeRequest.Last({ suffix: bytePosition(to) });
  }
  const offset = bytePosition(from);
  if (to === "") return RangeRequest.From({ offset });
  const last = bytePosition(to);
  return last < offset
    ? RangeRequest.Whole()
    : RangeRequest.From({ offset, length: last - offset + 1 });
};

/** R2 refuses a range starting past the end, so it's never asked for here. */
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
