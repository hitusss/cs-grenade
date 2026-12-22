import { useQuery } from "@rocicorp/zero/react";

import { queries } from "@cs-grenade/sync";

export function TacticBreadcrumb({ tacticId }: { tacticId: string }) {
  const [tactic, details] = useQuery(queries.tactics.byId({ id: tacticId }));
  const fallback =
    details.type === "complete"
      ? "Tactic not found. Return to Tactics and choose another Tactic."
      : "Loading…";

  return <span className="truncate">{tactic?.name ?? fallback}</span>;
}
