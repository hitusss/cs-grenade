import type { QueryResultDetails } from "@rocicorp/zero";

import { Data } from "effect";

import { isComplete } from "./is-complete";

export type EmptyReason = Data.TaggedEnum<{
  Loading: {};
  Missing: {};
  Failed: { readonly retry: () => void };
}>;
export const EmptyReason = Data.taggedEnum<EmptyReason>();

export const emptyReasonOf = (details: QueryResultDetails): EmptyReason => {
  if (details.type === "error") {
    return EmptyReason.Failed({ retry: details.retry });
  }

  return isComplete(details) ? EmptyReason.Missing() : EmptyReason.Loading();
};
