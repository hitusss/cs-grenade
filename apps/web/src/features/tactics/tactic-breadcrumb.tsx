import { useQuery } from "@rocicorp/zero/react";

import { queries } from "@cs-grenade/sync";

export function TacticBreadcrumb({ tacticId }: { tacticId: string }) {
  const [tactic, details] = useQuery(queries.tactics.byId({ id: tacticId }));
  return (
    <span className="truncate">
      {tactic?.name ?? (details.type === "complete" ? "Tactic not found" : "Loading…")}
    </span>
  );
}
