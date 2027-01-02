import type { GrenadeLineup, LandingSpot, Map } from "@cs-grenade/sync";
import type { QueryResultDetails } from "@rocicorp/zero";
import type { MapPageView } from "./map-page-view";
import type { RadarsUppermostFirst } from "./viewed-radar";
import type { GrenadeLineupFilter } from "@/features/grenade-lineups/grenade-lineup-filter";
import type { GrenadeLineupEdit } from "@/features/grenade-lineups/grenade-lineup-form";
import type { GrenadeLineupMediaIds } from "@/features/grenade-lineups/use-preload-grenade-lineup-media";
import type { SubmitStatus } from "@/lib/submit-status";

import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { Array, Option, pipe } from "effect";
import { ArrowLeftIcon, MapIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useMemo } from "react";

import { can, canChangeContent, queries } from "@cs-grenade/sync";

import { ConfirmButton } from "@/components/confirmation";
import { ContentState, LoadingState } from "@/components/content-state";
import { SubmitFailure } from "@/components/submit-failure";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { RestrictedPage } from "@/features/access/restricted-page";
import {
  defaultFilter,
  filterLandingSpots,
} from "@/features/grenade-lineups/grenade-lineup-filter";
import { GrenadeLineupFilterBar } from "@/features/grenade-lineups/grenade-lineup-filter-bar";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { GrenadeLineupOverlays } from "@/features/grenade-lineups/grenade-lineup-overlays";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "@/features/grenade-lineups/use-preload-grenade-lineup-media";
import { AddedBy } from "@/features/members/added-by";
import { EmptyResult } from "@/features/sync/empty-result";
import { isComplete } from "@/features/sync/is-complete";
import { isConfirmed } from "@/features/sync/is-confirmed";
import { QueryFailure } from "@/features/sync/query-failure";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import { useWidth } from "@/hooks/use-width";
import { deleteMap } from "./map-actions";
import { MapView } from "./map-view";
import { useCanDeleteMap } from "./use-can-delete-map";
import { useMapEditor } from "./use-map-editor";
import { shownRadarOf, viewedRadarOf } from "./viewed-radar";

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
  const navigate = useNavigate();
  const [map, details] = useQuery(queries.maps.byId({ id: mapId }));
  const { mutateConfirmed, status } = useMutate();
  const { deletion, confirmDelete } = usePendingDelete(mapId);
  const editor = useMapEditor({
    mapId,
    latest: Option.fromNullishOr(map),
    isComplete: isComplete(details),
  });

  const [landingSpots, landingSpotDetails] = useQuery(
    queries.grenadeLineups.landingSpotsOfMap({ mapId }),
  );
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
    requiredData: [landingSpotDetails],
    filter,
    onSaved: ({ radar, ...selection }) =>
      onViewChange({ ...selection, radar: Option.getOrUndefined(radar) }),
  });

  if (!can(access, "map.read")) {
    return <RestrictedPage title="Maps" />;
  }

  if (Deletion.guards.Deleting(deletion)) {
    return <LoadingState label={`Deleting ${deletion.name}…`} />;
  }

  return (
    <>
      {map === undefined ? (
        <EmptyResult details={details} loadingLabel="Loading Map…" subject="this Map">
          <ContentState
            icon={MapIcon}
            heading="h1"
            title="Map not found"
            hint="It may have been deleted. Return to Maps and choose another Map."
          />
        </EmptyResult>
      ) : (
        <MapDetails
          map={map}
          radars={radars}
          landingSpots={landingSpots}
          landingSpotDetails={landingSpotDetails}
          filter={filter}
          view={view}
          onViewChange={onViewChange}
          deletionStatus={status}
          onAddGrenadeLineup={grenadeLineupEditor.add}
          onEditGrenadeLineup={grenadeLineupEditor.edit}
          isGrenadeLineupFormOpen={grenadeLineupEditor.isOpen}
          onEdit={() => editor.edit(map)}
          onDelete={() =>
            void confirmDelete({
              name: map.name,
              mutation: mutateConfirmed(deleteMap(map.id)),
              onDeleted: () => void navigate({ to: "/maps", replace: true }),
            })
          }
        />
      )}
      {editor.dialog}
      {grenadeLineupEditor.dialog}
    </>
  );
}

interface LandingSpotWithMedia extends LandingSpot {
  readonly grenadeLineups: ReadonlyArray<GrenadeLineup & GrenadeLineupMediaIds>;
}

interface MapDetailsProps {
  map: Map;
  radars: RadarsUppermostFirst;
  landingSpots: ReadonlyArray<LandingSpotWithMedia>;
  landingSpotDetails: QueryResultDetails;
  filter: GrenadeLineupFilter;
  view: MapPageView;
  onViewChange: (change: MapPageView) => void;
  deletionStatus: SubmitStatus;
  onAddGrenadeLineup: () => void;
  onEditGrenadeLineup: (grenadeLineupId: string, edit: GrenadeLineupEdit) => void;
  isGrenadeLineupFormOpen: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

function MapDetails({
  map,
  radars,
  landingSpots,
  landingSpotDetails,
  filter,
  view,
  onViewChange,
  deletionStatus,
  onAddGrenadeLineup,
  onEditGrenadeLineup,
  isGrenadeLineupFormOpen,
  onEdit,
  onDelete,
}: MapDetailsProps) {
  const access = useAccess();
  const [mapWidth, measureMap] = useWidth();
  const widthStyle = { maxWidth: Option.getOrUndefined(mapWidth) };

  const canReadGrenadeLineups = can(access, "grenadeLineup.read");
  const shownLandingSpots = useMemo(
    () => (canReadGrenadeLineups ? filterLandingSpots(landingSpots, filter) : []),
    [canReadGrenadeLineups, landingSpots, filter],
  );
  const selectedLandingSpot = Array.findFirst(
    shownLandingSpots,
    (landingSpot) => landingSpot.id === view.landingSpot,
  );
  const selectedGrenadeLineups = Option.map(
    selectedLandingSpot,
    (landingSpot) => landingSpot.grenadeLineups,
  );
  usePreloadGrenadeLineupMedia(selectedGrenadeLineups);

  const selectedRadar = shownRadarOf(radars, view.radar);
  const otherThrowRadars = Array.filter(
    radars,
    (radar) =>
      (Option.isNone(selectedRadar) || radar.id !== selectedRadar.value.id) &&
      Option.exists(selectedGrenadeLineups, (grenadeLineups) =>
        Array.some(grenadeLineups, (grenadeLineup) => grenadeLineup.throwRadarId === radar.id),
      ),
  );
  const otherThrowRadarNames = Array.map(otherThrowRadars, (radar) => radar.name);
  const createdById = Option.fromNullishOr(map.createdById);
  const canEdit = canChangeContent(access, { content: "map", action: "update", createdById });
  const { canDelete, tacticDetails } = useCanDeleteMap(map, { landingSpots, landingSpotDetails });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <h1 className="sr-only">{map.name}</h1>
      <div className="mx-auto flex w-full flex-col gap-4 empty:hidden" style={widthStyle}>
        <SubmitFailure status={deletionStatus} />
        {canReadGrenadeLineups && (
          <QueryFailure details={landingSpotDetails} subject="this Map's Grenade Lineups" />
        )}
        <QueryFailure details={tacticDetails} subject="this Map's Tactics" />
        {canReadGrenadeLineups && (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <GrenadeLineupFilterBar
              filter={filter}
              onChange={(next) =>
                onViewChange({ ...next, landingSpot: undefined, grenadeLineup: undefined })
              }
            />
            {can(access, "grenadeLineup.create") && (
              <Button disabled={!isConfirmed(landingSpotDetails)} onClick={onAddGrenadeLineup}>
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
                selectedLandingSpotId={Option.map(selectedLandingSpot, ({ id }) => id)}
                onSelectLandingSpot={(landingSpot) =>
                  onViewChange({ landingSpot: Option.getOrUndefined(landingSpot) })
                }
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
      <div
        className="mx-auto flex w-full flex-wrap items-center justify-end gap-2 empty:hidden"
        style={widthStyle}
      >
        {Option.isSome(createdById) && <AddedBy memberId={createdById.value} className="mr-auto" />}
        {canEdit && (
          <Button variant="outline" onClick={onEdit}>
            <PencilIcon /> Edit Map
          </Button>
        )}
        {canDelete && (
          <ConfirmButton
            title={`Delete ${map.name}?`}
            description="Its Radars, Landing Spots, Grenade Lineups and Tactics are deleted with it. This can't be undone."
            action="Delete Map"
            onConfirm={onDelete}
          >
            Delete Map
          </ConfirmButton>
        )}
      </div>
      {view.grenadeLineup !== undefined && canReadGrenadeLineups && !isGrenadeLineupFormOpen && (
        <GrenadeLineupGuide
          grenadeLineupId={view.grenadeLineup}
          onClose={() => onViewChange({ grenadeLineup: undefined })}
          onEdit={onEditGrenadeLineup}
        />
      )}
    </div>
  );
}
