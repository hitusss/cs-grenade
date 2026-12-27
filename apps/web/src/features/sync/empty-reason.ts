import type { QueryResultDetails } from "@rocicorp/zero";

import { Data } from "effect";

export type EmptyReason = Data.TaggedEnum<{
  Loading: {};
  Missing: {};
  Failed: { readonly retry: () => void };
}>;
export const EmptyReason = Data.taggedEnum<EmptyReason>();

export function emptyReasonOf(details: QueryResultDetails): EmptyReason {
  if (details.type === "error") {
    return EmptyReason.Failed({ retry: details.retry });
  }

  return details.type === "complete" ? EmptyReason.Missing() : EmptyReason.Loading();
}
