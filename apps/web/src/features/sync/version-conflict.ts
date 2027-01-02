import type { Rejection } from "@cs-grenade/sync";

import { Option } from "effect";

import { rejectionMessage, versionOf } from "@cs-grenade/sync";

export const versionConflictOf = (
  expectedVersion: number,
  {
    latest,
    isComplete,
    deleted,
    stale,
  }: {
    readonly latest: Option.Option<{ readonly version: number | null }>;
    readonly isComplete: boolean;
    readonly deleted: string;
    readonly stale: Rejection;
  },
): Option.Option<string> => {
  if (Option.isNone(latest)) {
    return isComplete ? Option.some(deleted) : Option.none();
  }

  return versionOf(latest.value) === expectedVersion
    ? Option.none()
    : Option.some(rejectionMessage(stale));
};
