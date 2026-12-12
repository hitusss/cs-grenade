import { useConnectionState } from "@rocicorp/zero/react";

export type SyncStatus = ReturnType<typeof useConnectionState>["name"];

/** The state of the connection to zero-cache. */
export function useSyncStatus(): SyncStatus {
  return useConnectionState().name;
}
