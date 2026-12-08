import { useConnectionState } from "@rocicorp/zero/react";

const labels = {
  initializing: "starting…",
  connecting: "connecting…",
  connected: "connected",
  disconnected: "offline",
  "needs-auth": "sign-in required",
  error: "unavailable",
  closed: "closed",
} satisfies Record<ReturnType<typeof useConnectionState>["name"], string>;

export function SyncStatus() {
  const state = useConnectionState();
  return <>{labels[state.name]}</>;
}
