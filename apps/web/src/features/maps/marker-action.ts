import type { ReactNode } from "react";

import { Data } from "effect";

export type MarkerAction = Data.TaggedEnum<{
  None: {};
  Select: { readonly onSelect: () => void };
  Choose: { readonly renderChoices: (close: () => void) => ReactNode };
}>;

export const MarkerAction = Data.taggedEnum<MarkerAction>();
