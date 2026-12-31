import { can } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { TacticsTable } from "./tactics-table";

export function TacticsPage() {
  const access = useAccess();

  if (!can(access, "tactic.read")) {
    return <RestrictedPage title="Tactics" />;
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <TacticsTable />
    </div>
  );
}
