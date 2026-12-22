import type { ConnectionState } from "@rocicorp/zero";

import { useConnectionState } from "@rocicorp/zero/react";

export type SyncStatus = ConnectionState["name"];

export function useSyncStatus(): SyncStatus {
  return useConnectionState().name;
}
