import type { MediaId } from "@cs-grenade/contracts/media";
import type { Side } from "@cs-grenade/contracts/sides";
import type { GrenadeLineup, LandingSpot, Map } from "@cs-grenade/sync";
import type { GrenadeChoice } from "@/features/grenades/grenade-picker";
import type { ProfileContributions } from "@/features/members/profile-contributions";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { Array, Option, pipe, String } from "effect";
import { CrosshairIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import { DataTable } from "@/components/data-table";
import {
  activeColumnFilters,
  dataTableColumns,
  dataTableFeatures,
} from "@/components/data-table-features";
import { MatchCount, ResetFiltersButton } from "@/components/data-table-filters";
import { Input } from "@/components/ui/input";
import { useTablePages } from "@/components/use-table-pages";
import { useAccess } from "@/features/access/access-provider";
import { GrenadeIcon } from "@/features/grenades/grenade-icon";
import { GrenadePicker } from "@/features/grenades/grenade-picker";
import { grenadeLabels } from "@/features/grenades/labels";
import { MapName } from "@/features/maps/map-name";
import { grenadeLineupViewOf } from "@/features/maps/map-page-view";
import { MapPicker } from "@/features/maps/map-picker";
import { useMapFilter } from "@/features/maps/use-map-filter";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { sideLabels } from "@/features/sides/labels";
import { activeSideOf, matchesSide } from "@/features/sides/side-filter";
import { SideIcon } from "@/features/sides/side-icon";
import { SidePicker } from "@/features/sides/side-picker";
import { EmptyResult } from "@/features/sync/empty-result";
import { isComplete } from "@/features/sync/is-complete";
import { cn } from "@/lib/utils";
import { AddGrenadeLineup } from "./add-grenade-lineup";
import { defaultFilter } from "./grenade-lineup-filter";
import { GrenadeLineupGuide } from "./grenade-lineup-guide";
import { useGrenadeLineupEditor } from "./use-grenade-lineup-editor";
import { usePreloadGrenadeLineupMedia } from "./use-preload-grenade-lineup-media";

interface GrenadeLineupWithImages extends GrenadeLineup {
  readonly images: ReadonlyArray<{ readonly mediaId: MediaId }>;
}

interface GrenadeLineupRow {
  readonly entry: GrenadeLineupWithImages;
  readonly landingSpot: LandingSpot;
  readonly map: Map;
}

interface Filters {
  readonly search: string;
  readonly mapId: Option.Option<string>;
  readonly side: Side;
  readonly grenade: GrenadeChoice;
}

const defaults: Filters = { search: "", mapId: Option.none(), side: "any", grenade: "all" };

interface OpenedGuide {
  readonly grenadeLineupId: string;
  readonly mapId: string;
}

function GuideDialog({ grenadeLineupId, mapId, onClose }: OpenedGuide & { onClose: () => void }) {
  const [map, mapDetails] = useQuery(queries.maps.byId({ id: mapId }));
  const [landingSpots, landingSpotDetails] = useQuery(
    queries.grenadeLineups.landingSpotsOfMap({ mapId }),
  );
  const editor = useGrenadeLineupEditor({
    radars: Array.map(map?.radars ?? [], viewedRadarOf),
    landingSpots,
    requiredData: [mapDetails, landingSpotDetails],
    filter: defaultFilter,
  });

  return editor.isOpen ? (
    editor.dialog
  ) : (
    <GrenadeLineupGuide
      grenadeLineupId={grenadeLineupId}
      onClose={onClose}
      onEdit={editor.edit}
      showMapLink
    />
  );
}

function NameLink({
  row,
  onOpen,
}: {
  row: GrenadeLineupRow;
  onOpen: (row: GrenadeLineupRow) => void;
}) {
  const { entry, landingSpot, map } = row;

  return (
    <Link
      aria-haspopup="dialog"
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }

        event.preventDefault();
        onOpen(row);
      }}
      to="/maps/$mapId"
      params={{ mapId: map.id }}
      search={grenadeLineupViewOf(entry, landingSpot)}
      className="block font-medium after:absolute after:inset-0"
    >
      <span className="block truncate">{entry.name}</span>
      <span className="block text-xs font-normal wrap-anywhere text-muted-foreground md:hidden">
        {landingSpot.name}
        <span className="mt-1 flex flex-wrap items-center gap-1">
          <SideIcon side={entry.side} className="size-4" />
          {sideLabels[entry.side]} · <GrenadeIcon grenade={entry.grenade} className="size-4" />
          {grenadeLabels[entry.grenade]}
        </span>
      </span>
    </Link>
  );
}

const column = dataTableColumns<GrenadeLineupRow>();

const columnsOf = (onOpen: (row: GrenadeLineupRow) => void) =>
  column.columns([
    column.accessor((row) => row.entry.name, {
      id: "name",
      header: "Name",
      sortFn: "text",
      cell: ({ row }) => <NameLink row={row.original} onOpen={onOpen} />,
      filterFn: (row, _, query: string) =>
        row.original.entry.name.toLowerCase().includes(query) ||
        row.original.landingSpot.name.toLowerCase().includes(query),
    }),
    column.accessor((row) => row.map.name, {
      id: "map",
      header: "Map",
      sortFn: "text",
      cell: ({ row }) => <MapName map={row.original.map} />,
      filterFn: (row, _, id) => row.original.map.id === id,
    }),
    column.accessor((row) => row.landingSpot.name, {
      id: "landingSpot",
      header: "Landing Spot",
      sortFn: "text",
    }),
    column.accessor((row) => sideLabels[row.entry.side], {
      id: "side",
      header: "Side",
      sortFn: "text",
      filterFn: (row, _, side: Side) =>
        matchesSide({ filter: side, side: row.original.entry.side }),
      cell: ({ row, getValue }) => (
        <span className="flex items-center gap-2">
          <SideIcon side={row.original.entry.side} className="size-5" />
          {getValue()}
        </span>
      ),
    }),
    column.accessor((row) => grenadeLabels[row.entry.grenade], {
      id: "grenade",
      header: "Grenade",
      sortFn: "text",
      filterFn: (row, _, grenade) => row.original.entry.grenade === grenade,
      cell: ({ row, getValue }) => (
        <span className="flex items-center gap-2">
          <GrenadeIcon grenade={row.original.entry.grenade} className="size-4" />
          {getValue()}
        </span>
      ),
    }),
  ]);

const columnStyles: globalThis.Record<string, string> = {
  name: "w-2/3 md:w-1/3",
  landingSpot: "hidden md:table-cell",
  side: "hidden w-32 md:table-cell",
  grenade: "hidden w-32 md:table-cell",
};

export function GrenadeLineupsTable({ profile }: { profile?: ProfileContributions }) {
  const memberId = profile?.memberId;
  const access = useAccess();
  const [entries, details] = useQuery(
    queries.grenadeLineups.list(memberId === undefined ? {} : { memberId }),
  );
  const [filters, setFilters] = useState(defaults);
  const [guide, setGuide] = useState(Option.none<OpenedGuide>());
  const columns = useMemo(
    () =>
      columnsOf(({ entry, map }) =>
        setGuide(Option.some({ grenadeLineupId: entry.id, mapId: map.id })),
      ),
    [],
  );
  const { search, side, grenade } = filters;
  const available = useMemo(
    () =>
      pipe(
        entries,
        Array.map((entry) =>
          Option.all({
            entry: Option.some(entry),
            landingSpot: Option.fromNullishOr(entry.landingSpot),
            map: Option.fromNullishOr(entry.landingSpot?.radar?.map),
          }),
        ),
        Array.getSomes,
      ),
    [entries],
  );
  const { maps, mapId } = useMapFilter({ rows: available, selectedMapId: filters.mapId });
  const columnFilters = useMemo(
    () =>
      activeColumnFilters({
        name: Option.liftPredicate(search.trim().toLowerCase(), String.isNonEmpty),
        map: mapId,
        side: activeSideOf(side),
        grenade: Option.liftPredicate(grenade, (choice) => choice !== "all"),
      }),
    [search, mapId, side, grenade],
  );
  const hasCount = Array.isReadonlyArrayNonEmpty(available) || isComplete(details);
  const table = useTable({
    features: dataTableFeatures,
    data: available,
    getRowId: (row) => row.entry.id,
    enableSortingRemoval: false,
    state: { columnFilters },
    columns,
    initialState: { sorting: [{ id: "map", desc: false }] },
  });
  const pages = useTablePages(table);
  const pageGrenadeLineups = useMemo(
    () => Array.map(pages.rows, (row) => row.original.entry),
    [pages.rows],
  );
  usePreloadGrenadeLineupMedia(Option.some(pageGrenadeLineups));

  const canAdd = memberId === undefined && can(access, "grenadeLineup.create");
  const emptyHint = canAdd
    ? "Add your team's first Grenade Lineup to a Map."
    : "Grenade Lineups your team adds show up here.";
  const Heading = memberId === undefined ? "h1" : "h2";

  return (
    <section className="space-y-3" aria-labelledby="grenade-lineups">
      <div className="flex items-center gap-3">
        <Heading
          id="grenade-lineups"
          className={cn("mr-auto", profile ? "text-lg font-semibold" : "text-2xl font-bold")}
        >
          Grenade Lineups
        </Heading>
        {hasCount && (
          <MatchCount matching={table.getRowModel().rows.length} total={available.length} />
        )}
        {canAdd && <AddGrenadeLineup onAdded={(added) => setGuide(Option.some(added))} />}
      </div>
      {Array.match(available, {
        onEmpty: () => (
          <EmptyResult
            details={details}
            loadingLabel="Loading Grenade Lineups…"
            subject="Grenade Lineups"
          >
            <ContentState
              icon={CrosshairIcon}
              title="No Grenade Lineups yet"
              hint={profile?.emptyHint ?? emptyHint}
            />
          </EmptyResult>
        ),
        onNonEmpty: () => (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <Input
                type="search"
                className="h-10 flex-[1_1_15rem]"
                aria-label="Search by name or Landing Spot"
                placeholder="Search by name or Landing Spot"
                value={search}
                onChange={(event) => setFilters({ ...filters, search: event.target.value })}
              />
              <MapPicker
                allowAll
                maps={maps}
                value={mapId}
                onChange={(mapId) => setFilters({ ...filters, mapId })}
              />
              <SidePicker value={side} onChange={(side) => setFilters({ ...filters, side })} />
              <GrenadePicker
                allowAll
                value={grenade}
                onChange={(grenade) => setFilters({ ...filters, grenade })}
              />
              <ResetFiltersButton
                disabled={Array.isReadonlyArrayEmpty(columnFilters)}
                onReset={() => setFilters(defaults)}
              />
            </div>
            <DataTable
              table={table}
              pages={pages}
              label="Grenade Lineups"
              noMatchesTitle="No Grenade Lineups match these filters."
              columnStyles={columnStyles}
            />
          </>
        ),
      })}
      {Option.isSome(guide) && (
        <GuideDialog {...guide.value} onClose={() => setGuide(Option.none())} />
      )}
    </section>
  );
}
