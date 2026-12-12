import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useSyncStatus, type SyncStatus } from "@/features/sync/use-sync-status";
import { useApiStatus, type ApiStatus } from "@/features/system/use-api-status";
import { cn } from "@/lib/utils";

type Tone = "ok" | "pending" | "down";

const apiStates = {
  checking: { tone: "pending", label: "checking…" },
  ok: { tone: "ok", label: "ok" },
  unavailable: { tone: "down", label: "unavailable" },
} satisfies Record<ApiStatus, { tone: Tone; label: string }>;

const syncStates = {
  initializing: { tone: "pending", label: "starting…" },
  connecting: { tone: "pending", label: "connecting…" },
  connected: { tone: "ok", label: "connected" },
  disconnected: { tone: "down", label: "offline" },
  "needs-auth": { tone: "down", label: "sign-in required" },
  error: { tone: "down", label: "unavailable" },
  closed: { tone: "down", label: "closed" },
} satisfies Record<SyncStatus, { tone: Tone; label: string }>;

const dotColors = {
  ok: "bg-emerald-500",
  pending: "animate-pulse bg-amber-500",
  down: "bg-destructive",
} satisfies Record<Tone, string>;

/** Badges for whether the API and sync are reachable, with the details in a tooltip. */
export function ServiceStatus() {
  const api = apiStates[useApiStatus()];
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
