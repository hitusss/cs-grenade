import { Data, Option } from "effect";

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

export const needsRangeValidation = (range: RangeRequest, ifRange: string | undefined) =>
  !RangeRequest.$is("Whole")(range) &&
  (ifRange !== undefined || (RangeRequest.$is("Last")(range) && range.suffix === 0));

const single = /^bytes=(\d*)-(\d*)$/i;

const bytePositionOf = (digits: string) =>
  Math.min(globalThis.Number(digits), globalThis.Number.MAX_SAFE_INTEGER - 1);

export const rangeRequestOf = (rangeHeader: string | undefined): RangeRequest => {
  const [, from = "", to = ""] = rangeHeader?.trim().match(single) ?? [];
  if (from === "") {
    return to === "" ? RangeRequest.Whole() : RangeRequest.Last({ suffix: bytePositionOf(to) });
  } else {
    const offset = bytePositionOf(from);
    if (to === "") {
      return RangeRequest.From({ offset });
    } else {
      const last = bytePositionOf(to);
      return last < offset
        ? RangeRequest.Whole()
        : RangeRequest.From({ offset, length: last - offset + 1 });
    }
  }
};

// R2 refuses a range starting past the end, so it's never asked for here.
export const servedRangeOf = (request: RangeRequest, size: number): Option.Option<ByteRange> =>
  RangeRequest.$match(request, {
    Whole: () => Option.none<ByteRange>(),
    From: ({ offset, length = globalThis.Number.POSITIVE_INFINITY }) =>
      Option.some({
        offset,
        length: Math.max(0, Math.min(length, size - offset)),
      }),
    Last: ({ suffix }) => {
      const length = Math.min(suffix, size);
      return Option.some({ offset: size - length, length });
    },
  });
