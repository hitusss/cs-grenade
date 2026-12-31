import type { TooManyRequests } from "./too-many-requests.ts";

import { Match } from "effect";

export const checkRateLimitMessage = (
  error: TooManyRequests,
  { checked }: { readonly checked: string },
): string =>
  Match.valueTags(error, {
    TooManyRequests: () =>
      `Could not check ${checked} because too many requests came from your network. Wait a minute, then reload the page.`,
  });
