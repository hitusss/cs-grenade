import type { SyncContext, SyncSchema } from "@cs-grenade/sync";

import { useQuery, useZero } from "@rocicorp/zero/react";
import { useEffect } from "react";

import { can, queries } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";

export function PreloadTactics() {
  const access = useAccess();
  const zero = useZero<SyncSchema, undefined, SyncContext>();
  const [, mapDetails] = useQuery(queries.maps.list());
  const ready = mapDetails.type === "complete" && can(access, "tactic.read");

  useEffect(() => {
    if (!ready) return;
    return zero.preload(queries.tactics.list({})).cleanup;
  }, [zero, ready]);

  return null;
}
