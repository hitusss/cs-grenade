import type { Grenade, Side } from "@cs-grenade/contracts/grenade-lineups";

import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, MapIcon, PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

import { mediaUrl } from "@cs-grenade/contracts/media";
import { can, mutators, queries } from "@cs-grenade/sync";

import { ContentState, LoadingState } from "@/components/content-state";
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
  GrenadeLineupFilterBar,
} from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import {
  filterLandingSpots,
  GrenadeLineupOverlays,
} from "@/features/grenade-lineups/grenade-lineup-overlays";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "@/features/grenade-lineups/use-preload-grenade-lineup-media";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { useMutate } from "@/features/sync/use-mutate";
import { mapFieldsOf } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";
import { MapView } from "./map-view";
import { uppermostRadarOf } from "./radar-order";
import { usePendingDelete } from "./use-pending-delete";

export interface MapPageView {
  readonly radar?: string | undefined;
  readonly side?: Side | undefined;
  readonly grenade?: Grenade | undefined;
  readonly landingSpot?: string | undefined;
  readonly grenadeLineup?: string | undefined;
}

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
  const { mutateConfirmed: deleteMap, error } = useMutate();
  const filter = useMemo(
    () => ({
      grenade: view.grenade ?? defaultFilter.grenade,
      side: view.side ?? defaultFilter.side,
    }),
    [view.grenade, view.side],
  );
  const radars = (map?.radars ?? []).map((radar) => ({
    id: radar.id,
    name: radar.name,
    imageUrl: mediaUrl(radar.imageMediaId),
  }));
  const grenadeLineupEditor = useGrenadeLineupEditor({
    radars,
    landingSpots,
    filter,
    onSaved: onViewChange,
  });
  const navigate = useNavigate();
  const { deleting, confirmDelete } = usePendingDelete(mapId);
  const [mapWidth, measureMap] = useWidth();

  const showsGrenadeLineups = can(access, "grenadeLineup.read");
  const shownLandingSpots = useMemo(
    () => (showsGrenadeLineups ? filterLandingSpots(landingSpots, filter) : []),
    [showsGrenadeLineups, landingSpots, filter],
  );
  const selectedLandingSpot = shownLandingSpots.find(
    (landingSpot) => landingSpot.id === view.landingSpot,
  );
  usePreloadGrenadeLineupMedia(selectedLandingSpot?.grenadeLineups);

  if (!can(access, "map.read")) return <RestrictedPage title="Maps" />;

  if (map === undefined && deleting !== undefined) {
    return <LoadingState label={`Deleting ${deleting}…`} />;
  }

  if (map === undefined) {
    return details.type === "complete" ? (
      <ContentState
        icon={MapIcon}
        heading="h1"
        title="Map not found"
        hint="It may have been deleted."
      />
    ) : (
      <LoadingState label="Loading Map…" />
    );
  }

  const radarId =
    radars.find((radar) => radar.id === view.radar)?.id ?? uppermostRadarOf(radars)?.id;
  const otherThrowRadars = radars.filter(
    (radar) =>
      radar.id !== radarId &&
      selectedLandingSpot?.grenadeLineups.some(
        (grenadeLineup) => grenadeLineup.throwRadarId === radar.id,
      ) === true,
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <h1 className="sr-only">{map.name}</h1>
      <div
        className="mx-auto flex w-full flex-col gap-4 empty:hidden"
        style={{ maxWidth: mapWidth }}
      >
        {error !== undefined && (
          <p
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {showsGrenadeLineups && (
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
            radarId={radarId}
            onRadarChange={(radar) => onViewChange({ radar })}
            onPick={
              selectedLandingSpot === undefined
                ? undefined
                : () => onViewChange({ landingSpot: undefined })
            }
            overlays={(shownRadarId) => (
              <GrenadeLineupOverlays
                radarId={shownRadarId}
                radars={radars}
                landingSpots={shownLandingSpots}
                filter={filter}
                selectedLandingSpotId={selectedLandingSpot?.id}
                onSelectLandingSpot={(landingSpot) => onViewChange({ landingSpot })}
                onShowRadar={(radar) => onViewChange({ radar })}
                onOpenGrenadeLineup={(grenadeLineup) => onViewChange({ grenadeLineup })}
              />
            )}
          />
          {selectedLandingSpot !== undefined && (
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
                {selectedLandingSpot.name}: pick a Throw Position
                {otherThrowRadars.length > 0 &&
                  `, also on ${otherThrowRadars.map((radar) => radar.name).join(", ")}`}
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
                      void confirmDelete(
                        map.name,
                        deleteMap(mutators.maps.delete({ id: map.id })),
                        () => {
                          void navigate({ to: "/maps" });
                        },
                      )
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
      {view.grenadeLineup !== undefined && showsGrenadeLineups && (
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

function useWidth(): [number | undefined, (element: HTMLElement | null) => () => void] {
  const [width, setWidth] = useState<number>();
  const measure = useCallback((element: HTMLElement | null) => {
    if (element === null) return () => {};
    setWidth(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(entry.borderBoxSize[0]?.inlineSize);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [width, measure];
}
