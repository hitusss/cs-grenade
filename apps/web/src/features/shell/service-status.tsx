import type { SyncStatus } from "@/features/sync/use-sync-status";
import type { ApiStatus } from "@/features/system/use-api-status";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSyncStatus } from "@/features/sync/use-sync-status";
import { useApiStatus } from "@/features/system/use-api-status";
import { cn } from "@/lib/utils";

type Tone = "ok" | "pending" | "down";

const apiStates = {
  Checking: { tone: "pending", label: "checking…" },
  Available: { tone: "ok", label: "ok" },
  Unreachable: { tone: "down", label: "health check failed. Check your connection." },
  InvalidResponse: {
    tone: "down",
    label: "unexpected health check response. Check the API version.",
  },
} satisfies globalThis.Record<ApiStatus["_tag"], { tone: Tone; label: string }>;

const syncStates = {
  initializing: { tone: "pending", label: "starting…" },
  connecting: { tone: "pending", label: "connecting…" },
  connected: { tone: "ok", label: "connected" },
  disconnected: { tone: "down", label: "offline. Check your connection." },
  "needs-auth": { tone: "down", label: "authentication required. Sign in again." },
  error: { tone: "down", label: "connection failed. Reload the page to reconnect." },
  closed: { tone: "down", label: "connection closed. Reload the page to reconnect." },
} satisfies globalThis.Record<SyncStatus, { tone: Tone; label: string }>;

const dotColors = {
  ok: "bg-emerald-500",
  pending: "motion-safe:animate-pulse bg-amber-500",
  down: "bg-destructive",
} satisfies globalThis.Record<Tone, string>;

export function ServiceStatus() {
  const api = apiStates[useApiStatus()._tag];
  const sync = syncStates[useSyncStatus()];

  return (
    <div className="flex items-center gap-2 px-2">
      <StatusBadge name="API" {...api} />
      <StatusBadge name="Sync" {...sync} />
    </div>
  );
}

function StatusBadge({ name, tone, label }: { name: string; tone: Tone; label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant="outline" aria-label={`${name} status: ${label}`} />}>
        <span aria-hidden className={cn("size-1.5 rounded-full", dotColors[tone])} />
        {name}
      </TooltipTrigger>
      <TooltipContent side="top">
        {name} status: {label}
      </TooltipContent>
    </Tooltip>
  );
}
