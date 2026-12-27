import { Effect } from "effect";
import { useEffect } from "react";

import { removeSyncedData } from "./remove-synced-data";

const forgetSyncedData = removeSyncedData.pipe(
  Effect.catchTag("SyncedDataNotRemoved", ({ cause }) =>
    Effect.logWarning(
      "Synced data could not be removed from this browser. Check the browser's storage for this site.",
      cause,
    ),
  ),
  Effect.satisfiesErrorType<never>(),
);

export function useForgetSyncedData({ signedOut }: { readonly signedOut: boolean }) {
  useEffect(() => {
    if (!signedOut) {
      return;
    }

    const controller = new AbortController();
    Effect.runFork(forgetSyncedData, { signal: controller.signal });

    return () => controller.abort();
  }, [signedOut]);
}
