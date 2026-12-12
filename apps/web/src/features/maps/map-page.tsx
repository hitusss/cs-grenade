import type { Grenade, Side } from "@cs-grenade/contracts/grenade-lineups";

import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, PencilIcon, PlusIcon, TrashIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { mediaUrl } from "@cs-grenade/contracts/media";
import { can, mutators, queries } from "@cs-grenade/sync";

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
import { useMutate } from "@/features/sync/use-mutate";
import { mapFieldsOf } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";
import { MapView } from "./map-view";
import { NoMapAccess } from "./no-map-access";

/** What the Map page shows, kept in its URL so it can be shared and reloaded. */
export interface MapPageView {
  /** The Radar shown. The uppermost when not set. */
  readonly radar?: string | undefined;
  readonly side?: Side | undefined;
  readonly grenade?: Grenade | undefined;
  /** The Landing Spot selected, whose Throw Positions show. */
  readonly landingSpot?: string | undefined;
  /** The Grenade Lineup whose guide is open. */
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
  const { mutateConfirmed, error } = useMutate();
  const filter = {
    grenade: view.grenade ?? defaultFilter.grenade,
    side: view.side ?? defaultFilter.side,
  };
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
  // The name of the Map being deleted. It disappears locally right away, but this page
  // stays until the server agrees, so a refusal shows here instead of on the next page.
  const [deleting, setDeleting] = useState<string>();
  const [mapWidth, measureMap] = useWidth();
  const shownMapId = useRef<string | undefined>(mapId);
  useEffect(() => {
    shownMapId.current = mapId;
    return () => {
      shownMapId.current = undefined;
    };
  }, [mapId]);

  if (!can(access, "map.read")) return <NoMapAccess />;

  if (map === undefined && deleting !== undefined) {
    return <p className="text-sm text-muted-foreground">Deleting {deleting}…</p>;
  }

  if (map === undefined) {
    return details.type === "complete" ? (
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Map not found</h1>
        <p className="text-sm text-muted-foreground">It may have been deleted.</p>
      </div>
    ) : null;
  }

  const radarId = radars.find((radar) => radar.id === view.radar)?.id ?? radars[0]?.id;
  const showsGrenadeLineups = can(access, "grenadeLineup.read");
  const shownLandingSpots = showsGrenadeLineups ? filterLandingSpots(landingSpots, filter) : [];
  const selectedLandingSpot = shownLandingSpots.find(
    (landingSpot) => landingSpot.id === view.landingSpot,
  );
  // The other Radars its Grenade Lineups are thrown from, such as floors above.
  const otherThrowRadars = radars.filter(
    (radar) =>
      radar.id !== radarId &&
      selectedLandingSpot?.grenadeLineups.some(
        (grenadeLineup) => grenadeLineup.throwRadarId === radar.id,
      ) === true,
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* The breadcrumb shows the Map's logo and name. */}
      <h1 className="sr-only">{map.name}</h1>
      {/* As wide as the Map, like its actions below it, so they line up with it. */}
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
      {/*
        The largest square that fits the space left, at least 480px. That's the flex basis,
        not a min-height: when the page's height is open, Chrome sizes `cqh` by the basis.
      */}
      <div className="@container-size flex-[1_0_480px]">
        {/* Isolated, so what floats over the Map stays under dialogs, like its own controls. */}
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
              onSave={(changes) =>
                mutateConfirmed(mutators.maps.update({ id: map.id, ...changes }))
              }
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
                    Its Radars and Grenade Lineups are deleted with it. This can’t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={async () => {
                      setDeleting(map.name);
                      const failed = await mutateConfirmed(mutators.maps.delete({ id: map.id }));
                      setDeleting(undefined);
                      // Unless the Member has already moved on to another page.
                      if (failed === undefined && shownMapId.current === map.id) {
                        void navigate({ to: "/maps" });
                      }
                    }}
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

/** The width of the element given the returned ref, kept up to date as it resizes. */
function useWidth(): [number | undefined, (element: HTMLElement | null) => () => void] {
  const [width, setWidth] = useState<number>();
  const measure = useCallback((element: HTMLElement | null) => {
    if (element === null) return () => {};
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(entry.borderBoxSize[0]?.inlineSize);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [width, measure];
}
