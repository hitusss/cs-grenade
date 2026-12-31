import { useQuery } from "@rocicorp/zero/react";

import { queries } from "@cs-grenade/sync";

export function TacticBreadcrumb({ tacticId }: { tacticId: string }) {
  const [tactic] = useQuery(queries.tactics.byId({ id: tacticId }));

  if (tactic === undefined) {
    return null;
  }

  return <span className="truncate">{tactic.name}</span>;
}
