import { useQuery } from "@rocicorp/zero/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Effect } from "effect";
import { MapIcon, PlusIcon } from "lucide-react";

import { MapId } from "@cs-grenade/contracts/maps";
import { can, mutators, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { useMutate } from "@/features/sync/use-mutate";
import { emptyMapFields } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";
import { MapLogo } from "./map-logo";

export function MapsPage() {
  const access = useAccess();
  const [maps, details] = useQuery(queries.maps.list());
  const canReadGrenadeLineups = can(access, "grenadeLineup.read");
  const grenadeLineupsOfRadar = useGrenadeLineupCounts(canReadGrenadeLineups);
  const { mutateConfirmed } = useMutate();
  const navigate = useNavigate();

  if (!can(access, "map.read")) return <RestrictedPage title="Maps" />;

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
          <MapFormDialog
            title="Add Map"
            description="Give the Map a name, a logo and at least one Radar."
            submitLabel="Add Map"
            trigger={
              <Button>
                <PlusIcon /> Add Map
              </Button>
            }
            initial={emptyMapFields}
            onSave={(map) => {
              const id = MapId.make(crypto.randomUUID());
              return mutateConfirmed(mutators.maps.create({ id, ...map })).pipe(
                Effect.tap(() =>
                  Effect.sync(() => {
                    void navigate({ to: "/maps/$mapId", params: { mapId: id } });
                  }),
                ),
              );
            }}
          />
        )}
      </div>
      {maps.length === 0 ? (
        details.type === "complete" ? (
          <ContentState
            icon={MapIcon}
            title="No Maps yet"
            hint={
              can(access, "map.create")
                ? "Add the first Map your team plays."
                : "Ask a Member who can create Maps to add one."
            }
          />
        ) : (
          <LoadingState label="Loading Maps…" />
        )
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
          {maps.map((map) => (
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
                      {grenadeLineupsOfRadar === undefined
                        ? "…"
                        : grenadeLineupCount(
                            map.radars.reduce(
                              (count, radar) => count + (grenadeLineupsOfRadar.get(radar.id) ?? 0),
                              0,
                            ),
                          )}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function useGrenadeLineupCounts(enabled: boolean) {
  const [counts, details] = useQuery(enabled && queries.grenadeLineups.countsByThrowRadar());
  const hasCounts = details.type === "complete" || details.type === "cached";
  const [landingSpots, spotsDetails] = useQuery(
    enabled && !hasCounts && queries.grenadeLineups.landingSpots(),
  );

  if (hasCounts && counts) {
    return new Map(counts.map(({ throwRadarId, count }) => [throwRadarId, count]));
  }
  if (!landingSpots || (spotsDetails.type !== "cached" && spotsDetails.type !== "complete")) {
    return undefined;
  }

  const byRadar = new Map<string, number>();
  for (const spot of landingSpots) {
    byRadar.set(spot.radarId, (byRadar.get(spot.radarId) ?? 0) + spot.grenadeLineups.length);
  }
  return byRadar;
}

const grenadeLineupCount = (count: number) =>
  count === 1 ? "1 Grenade Lineup" : `${count} Grenade Lineups`;
