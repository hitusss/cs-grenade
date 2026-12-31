import { can } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { GrenadeLineupsTable } from "./grenade-lineups-table";

export function GrenadeLineupsPage() {
  const access = useAccess();

  if (!can(access, "grenadeLineup.read")) {
    return <RestrictedPage title="Grenade Lineups" />;
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <GrenadeLineupsTable />
    </div>
  );
}
