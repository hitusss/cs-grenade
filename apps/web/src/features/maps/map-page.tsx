import type { MapPageView } from "./map-page-view";

import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { Array, Option, pipe } from "effect";
import { ArrowLeftIcon, MapIcon, PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useMemo } from "react";

import { can, mutators, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
import { SubmitFailure } from "@/components/submit-failure";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import {
  defaultFilter,
  filterLandingSpots,
} from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupFilterBar } from "@/features/grenade-lineups/grenade-lineup-filter-bar";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { GrenadeLineupOverlays } from "@/features/grenade-lineups/grenade-lineup-overlays";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "@/features/preloading/use-preload-grenade-lineup-media";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import { useWidth } from "@/hooks/use-width";
import { mapFieldsOf } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";
import { MapView } from "./map-view";
import { radarForView, viewedRadarOf } from "./viewed-radar";

export function MapPage({
  mapId,
  view,
  onViewChange,
}: {
  mapId: string;
  view: MapPageView;
  onViewChange: (change: MapPageView) => void;
}) {
  const access = useAccess();
  const [map, details] = useQuery(queries.maps.byId({ id: mapId }));
  const [landingSpots] = useQuery(queries.grenadeLineups.landingSpotsOfMap({ mapId }));
  const { mutateConfirmed: updateMap } = useMutate();
  const { mutateConfirmed: deleteMap, status } = useMutate();
  const filter = useMemo(
    () => ({
      grenade: view.grenade ?? defaultFilter.grenade,
      side: view.side ?? defaultFilter.side,
    }),
    [view.grenade, view.side],
  );
  const radars = Array.map(map?.radars ?? [], viewedRadarOf);
  const grenadeLineupEditor = useGrenadeLineupEditor({
    radars,
    landingSpots,
    filter,
    onSaved: ({ radar, ...selection }) =>
      onViewChange({ ...selection, radar: Option.getOrUndefined(radar) }),
  });
  const navigate = useNavigate();
  const { deletion, confirmDelete } = usePendingDelete(mapId);
  const [mapWidth, measureMap] = useWidth();

  const canReadGrenadeLineups = can(access, "grenadeLineup.read");
  const shownLandingSpots = useMemo(
    () => (canReadGrenadeLineups ? filterLandingSpots(landingSpots, filter) : []),
    [canReadGrenadeLineups, landingSpots, filter],
  );
  const selectedLandingSpot = Array.findFirst(
    shownLandingSpots,
    (spot) => spot.id === view.landingSpot,
  );
  const selectedGrenadeLineups = Option.map(
    selectedLandingSpot,
    (landingSpot) => landingSpot.grenadeLineups,
  );
  usePreloadGrenadeLineupMedia(Option.getOrUndefined(selectedGrenadeLineups));

  if (!can(access, "map.read")) {
    return <RestrictedPage title="Maps" />;
  }

  if (map === undefined && Deletion.guards.Deleting(deletion)) {
    return <LoadingState label={`Deleting ${deletion.name}…`} />;
  }

  if (map === undefined) {
    return details.type === "complete" ? (
      <ContentState
        icon={MapIcon}
        heading="h1"
        title="Map not found"
        hint="It may have been deleted. Return to Maps and choose another Map."
      />
    ) : (
      <LoadingState label="Loading Map…" />
    );
  }

  const selectedRadar = radarForView(radars, view.radar);
  const otherThrowRadars = Array.filter(
    radars,
    (radar) =>
      (Option.isNone(selectedRadar) || radar.id !== selectedRadar.value.id) &&
      Option.exists(selectedGrenadeLineups, (grenadeLineups) =>
        Array.some(grenadeLineups, (grenadeLineup) => grenadeLineup.throwRadarId === radar.id),
      ),
  );
  const otherThrowRadarNames = Array.map(otherThrowRadars, (radar) => radar.name);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <h1 className="sr-only">{map.name}</h1>
      <div
        className="mx-auto flex w-full flex-col gap-4 empty:hidden"
        style={{ maxWidth: mapWidth }}
      >
        <SubmitFailure status={status} />
        {canReadGrenadeLineups && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <GrenadeLineupFilterBar
              filter={filter}
              onChange={(next) =>
                onViewChange({ ...next, landingSpot: undefined, grenadeLineup: undefined })
              }
            />
            {can(access, "grenadeLineup.create") && (
              <Button onClick={grenadeLineupEditor.add}>
                <PlusIcon /> Add Grenade Lineup
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="@container-size flex-[1_0_480px]">
        <div ref={measureMap} className="relative isolate mx-auto w-[min(100cqw,100cqh)]">
          <MapView
            className="w-full"
            radars={radars}
            radarId={pipe(
              selectedRadar,
              Option.map((radar) => radar.id),
              Option.getOrUndefined,
            )}
            onRadarChange={(radar) => onViewChange({ radar })}
            onPointSelect={
              Option.isNone(selectedLandingSpot)
                ? undefined
                : () => onViewChange({ landingSpot: undefined })
            }
            overlays={(shownRadarId) => (
              <GrenadeLineupOverlays
                radarId={shownRadarId}
                radars={radars}
                landingSpots={shownLandingSpots}
                filter={filter}
                selectedLandingSpotId={pipe(
                  selectedLandingSpot,
                  Option.map((landingSpot) => landingSpot.id),
                  Option.getOrUndefined,
                )}
                onSelectLandingSpot={(landingSpot) => onViewChange({ landingSpot })}
                onShowRadar={(radar) => onViewChange({ radar })}
                onOpenGrenadeLineup={(grenadeLineup) => onViewChange({ grenadeLineup })}
              />
            )}
          />
          {Option.isSome(selectedLandingSpot) && (
            <div className="absolute bottom-3 left-3 z-1000 flex items-center gap-2">
              <Button
                variant="secondary"
                size="lg"
                className="shadow-md"
                onClick={() => onViewChange({ landingSpot: undefined })}
              >
                <ArrowLeftIcon /> All Landing Spots
              </Button>
              <span className="rounded-md bg-black/70 px-2 py-1 text-xs text-white">
                {selectedLandingSpot.value.name}: pick a Throw Position
                {Array.isReadonlyArrayNonEmpty(otherThrowRadarNames) &&
                  `, also on ${Array.join(otherThrowRadarNames, ", ")}`}
              </span>
            </div>
          )}
        </div>
      </div>
      {(can(access, "map.update") || can(access, "map.delete")) && (
        <div className="mx-auto flex w-full justify-end gap-2" style={{ maxWidth: mapWidth }}>
          {can(access, "map.update") && (
            <MapFormDialog
              title={`Edit ${map.name}`}
              description="Change the Map's name, logo or Radars."
              submitLabel="Save changes"
              trigger={
                <Button variant="outline">
                  <PencilIcon /> Edit Map
                </Button>
              }
              initial={() => mapFieldsOf(map)}
              onSave={(changes) => updateMap(mutators.maps.update({ id: map.id, ...changes }))}
            />
          )}
          {can(access, "map.delete") && (
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="destructive" />}>
                <TrashIcon /> Delete Map
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {map.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Its Radars, Tactics and Grenade Lineups are deleted with it. This can’t be
                    undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() =>
                      void confirmDelete({
                        name: map.name,
                        mutation: deleteMap(mutators.maps.delete({ id: map.id })),
                        onDeleted: () => {
                          void navigate({ to: "/maps" });
                        },
                      })
                    }
                  >
                    Delete Map
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
      {view.grenadeLineup !== undefined && canReadGrenadeLineups && (
        <GrenadeLineupGuide
          grenadeLineupId={view.grenadeLineup}
          onClose={() => onViewChange({ grenadeLineup: undefined })}
          onEdit={(grenadeLineupId, fields) => {
            onViewChange({ grenadeLineup: undefined });
            grenadeLineupEditor.edit(grenadeLineupId, fields);
          }}
        />
      )}
      {grenadeLineupEditor.dialog}
    </div>
  );
}
