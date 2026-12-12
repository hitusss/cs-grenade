import { useConnectionState } from "@rocicorp/zero/react";

export type SyncStatus = ReturnType<typeof useConnectionState>["name"];

export function useSyncStatus(): SyncStatus {
  return useConnectionState().name;
}
