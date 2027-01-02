import { Data, Option } from "effect";

interface ByteRange {
  readonly offset: number;
  readonly length: number;
}

export type RangeRequest = Data.TaggedEnum<{
  Whole: {};
  From: { readonly offset: number; readonly length: Option.Option<number> };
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
      return RangeRequest.From({ offset, length: Option.none() });
    } else {
      const last = bytePositionOf(to);

      return last < offset
        ? RangeRequest.Whole()
        : RangeRequest.From({ offset, length: Option.some(last - offset + 1) });
    }
  }
};

export const servedRangeOf = (request: RangeRequest, size: number): Option.Option<ByteRange> =>
  RangeRequest.$match(request, {
    Whole: () => Option.none<ByteRange>(),
    From: ({ offset, length }) => {
      const available = Math.max(0, size - offset);

      return Option.some({
        offset,
        length: Option.match(length, {
          onNone: () => available,
          onSome: (requested) => Math.min(requested, available),
        }),
      });
    },
    Last: ({ suffix }) => {
      const length = Math.min(suffix, size);

      return Option.some({ offset: size - length, length });
    },
  });
