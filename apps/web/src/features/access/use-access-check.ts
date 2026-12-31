import type { QueryResultDetails } from "@rocicorp/zero";

import { useQuery } from "@rocicorp/zero/react";
import { Array, Data } from "effect";

import { queries } from "@cs-grenade/sync";

export type AccessCheck = Data.TaggedEnum<{
  Checking: {};
  Confirmed: {};
  Failed: { readonly retry: () => void };
}>;
export const AccessCheck = Data.taggedEnum<AccessCheck>();

export function accessCheckOf(results: ReadonlyArray<QueryResultDetails>): AccessCheck {
  const failures = Array.filter(results, (details) => details.type === "error");
  if (Array.isReadonlyArrayNonEmpty(failures)) {
    return AccessCheck.Failed({
      retry: () => {
        for (const failure of failures) {
          failure.retry();
        }
      },
    });
  }

  return Array.some(results, (details) => details.type === "unknown")
    ? AccessCheck.Checking()
    : AccessCheck.Confirmed();
}

export function useAccessCheck(): AccessCheck {
  const [, instanceDetails] = useQuery(queries.access.instance());
  const [, rolesDetails] = useQuery(queries.access.viewerRoles());

  return accessCheckOf([instanceDetails, rolesDetails]);
}
