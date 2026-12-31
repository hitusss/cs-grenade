import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useQuery, useZero } from "@rocicorp/zero/react";
import { useEffect, useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { isComplete } from "@/features/sync/is-complete";

export function PreloadQueries() {
  const access = useAccess();
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [, mapDetails] = useQuery(queries.maps.list());
  const [grenadeLineupsSettled, setGrenadeLineupsSettled] = useState(false);
  const canPreloadGrenadeLineups = isComplete(mapDetails) && can(access, "grenadeLineup.read");
  const canPreloadTactics = grenadeLineupsSettled && can(access, "tactic.read");

  useEffect(() => {
    if (!canPreloadGrenadeLineups) {
      return;
    }

    const controller = new AbortController();
    const settle = () => {
      if (!controller.signal.aborted) {
        setGrenadeLineupsSettled(true);
      }
    };
    const { cleanup, complete } = zero.preload(queries.grenadeLineups.list({}));
    void complete.then(settle, settle);

    return () => {
      controller.abort();
      setGrenadeLineupsSettled(false);
      cleanup();
    };
  }, [zero, canPreloadGrenadeLineups]);

  useEffect(() => {
    if (!canPreloadTactics) {
      return;
    }

    return zero.preload(queries.tactics.list({})).cleanup;
  }, [zero, canPreloadTactics]);

  return null;
}
