import type { MapFields } from "./map-form";

import { useQuery } from "@rocicorp/zero/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Array, Effect, Option } from "effect";
import { MapIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import { formatGrenadeLineupCount } from "@/features/grenade-lineups/labels";
import { useGrenadeLineupCounts } from "@/features/grenade-lineups/use-grenade-lineup-counts";
import { EmptyResult } from "@/features/sync/empty-result";
import { QueryFailure } from "@/features/sync/query-failure";
import { useMutate } from "@/features/sync/use-mutate";
import { sortedByName } from "@/lib/names";
import { createMap } from "./map-actions";
import { emptyMapFields } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";
import { MapLogo } from "./map-logo";

export function MapsPage() {
  const access = useAccess();
  const [maps, details] = useQuery(queries.maps.list());
  const canReadGrenadeLineups = can(access, "grenadeLineup.read");
  const { countsByRadar, details: countDetails } = useGrenadeLineupCounts(canReadGrenadeLineups);
  const { mutateConfirmed } = useMutate();
  const navigate = useNavigate();
  const [newMap, setNewMap] = useState(Option.none<MapFields>());

  if (!can(access, "map.read")) {
    return <RestrictedPage title="Maps" />;
  }

  const emptyHint = can(access, "map.create")
    ? "Add the first Map your team plays."
    : "Ask a Member who can add Maps to add one.";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">Maps</h1>
          <p className="text-sm text-muted-foreground">
            The Maps your team plays, each with its Radars.
          </p>
        </div>
        {can(access, "map.create") && (
          <Button onClick={() => setNewMap(Option.some(emptyMapFields()))}>
            <PlusIcon /> Add Map
          </Button>
        )}
      </div>
      {Option.isSome(newMap) && (
        <MapFormDialog
          title="Add Map"
          description="Give the Map a name, a logo and at least one Radar."
          submitLabel="Add Map"
          initial={newMap.value}
          onClose={() => setNewMap(Option.none())}
          onSave={(map) =>
            Effect.flatMap(mutateConfirmed(createMap(map)), (mapId) =>
              Effect.sync(() => {
                void navigate({ to: "/maps/$mapId", params: { mapId }, ignoreBlocker: true });
              }),
            )
          }
        />
      )}
      <QueryFailure details={countDetails} subject="Grenade Lineup counts" />
      {Array.match(maps, {
        onEmpty: () => (
          <EmptyResult details={details} loadingLabel="Loading Maps…" subject="Maps">
            <ContentState icon={MapIcon} title="No Maps yet" hint={emptyHint} />
          </EmptyResult>
        ),
        onNonEmpty: () => (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
            {Array.map(sortedByName(maps), (map) => (
              <li key={map.id}>
                <Link
                  to="/maps/$mapId"
                  params={{ mapId: map.id }}
                  className="flex items-center gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted"
                >
                  <MapLogo mediaId={map.logoMediaId} className="size-10" />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{map.name}</span>
                    {canReadGrenadeLineups && (
                      <span className="text-xs text-muted-foreground">
                        {Option.isNone(countsByRadar)
                          ? "…"
                          : formatGrenadeLineupCount(
                              Array.reduce(
                                map.radars,
                                0,
                                (count, radar) => count + (countsByRadar.value.get(radar.id) ?? 0),
                              ),
                            )}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ),
      })}
    </div>
  );
}
