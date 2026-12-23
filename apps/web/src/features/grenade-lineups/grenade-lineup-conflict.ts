import { Option } from "effect";

import { Rejection, rejectionMessage, versionOf } from "@cs-grenade/sync";

export const grenadeLineupConflictOf = (
  {
    grenadeLineupId,
    expectedVersion,
  }: { readonly grenadeLineupId: string; readonly expectedVersion: number },
  {
    latest,
    isComplete,
  }: {
    readonly latest: Option.Option<{ readonly version: number | null }>;
    readonly isComplete: boolean;
  },
): Option.Option<string> => {
  if (Option.isNone(latest)) {
    return isComplete
      ? Option.some(
          rejectionMessage(Rejection.cases.MissingGrenadeLineup.make({ grenadeLineupId })),
        )
      : Option.none();
  }

  return versionOf(latest.value) === expectedVersion
    ? Option.none()
    : Option.some(rejectionMessage(Rejection.cases.StaleGrenadeLineup.make({ grenadeLineupId })));
};
