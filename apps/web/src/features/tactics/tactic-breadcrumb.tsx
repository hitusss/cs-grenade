import { useQuery } from "@rocicorp/zero/react";

import { queries } from "@cs-grenade/sync";

import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";

export function TacticBreadcrumb({ tacticId }: { tacticId: string }) {
  const [tactic, details] = useQuery(queries.tactics.byId({ id: tacticId }));
  const fallback = EmptyReason.$match(emptyReasonOf(details), {
    Loading: () => "Loading…",
    Missing: () => "Tactic not found. Return to Tactics and choose another Tactic.",
    Failed: () => "Tactic unavailable",
  });

  return <span className="truncate">{tactic?.name ?? fallback}</span>;
}
