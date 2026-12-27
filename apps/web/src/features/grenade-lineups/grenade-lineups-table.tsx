import type { MediaId } from "@cs-grenade/contracts/media";
import type { GrenadeLineup, LandingSpot, Map as GameMap } from "@cs-grenade/sync";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { Array, Option, pipe } from "effect";
import { CrosshairIcon, RotateCcwIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { type Side } from "@cs-grenade/contracts/sides";
import { can, canChangeGrenadeLineup, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import {
  activeColumnFilters,
  DataTable,
  dataTableColumns,
  dataTableFeatures,
  useTablePages,
} from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccess } from "@/features/access/access-provider";
import { GrenadeIcon } from "@/features/grenades/grenade-icon";
import { GrenadePicker, type GrenadeChoice } from "@/features/grenades/grenade-picker";
import { grenadeLabels } from "@/features/grenades/labels";
import { MapName } from "@/features/maps/map-name";
import { MapPicker } from "@/features/maps/map-picker";
import { useMapFilter } from "@/features/maps/use-map-filter";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { usePreloadGrenadeLineupMedia } from "@/features/preloading/use-preload-grenade-lineup-media";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { sideNames } from "@/features/sides/labels";
import { matchesSide, sideFilterValue } from "@/features/sides/side-filter";
import { SideIcon } from "@/features/sides/side-icon";
import { SidePicker } from "@/features/sides/side-picker";
import { EmptyResult } from "@/features/sync/empty-result";
import { AddGrenadeLineup } from "./add-grenade-lineup";
import { GrenadeLineupGuide } from "./grenade-lineup-guide";
import { useGrenadeLineupEditor } from "./use-grenade-lineup-editor";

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

interface GrenadeLineupWithImages extends GrenadeLineup {
  readonly images: ReadonlyArray<{ readonly mediaId: MediaId }>;
}

interface GrenadeLineupRow {
  entry: GrenadeLineupWithImages;
  landingSpot: LandingSpot;
  map: GameMap;
}

interface Filters {
  search: string;
  mapId: string;
  side: Side;
  grenade: GrenadeChoice;
}

const defaults: Filters = { search: "", mapId: "", side: "any", grenade: "all" };

function GuideDialog({
  entry,
  mapId,
  onClose,
}: {
  entry: GrenadeLineup;
  mapId: string;
  onClose: () => void;
}) {
  const canEdit = canChangeGrenadeLineup(useAccess(), {
    grenadeLineup: entry,
    permission: "grenadeLineup.update",
  });
  const [map] = useQuery(queries.maps.byId({ id: mapId }), { enabled: canEdit });
  const [landingSpots] = useQuery(queries.grenadeLineups.landingSpotsOfMap({ mapId }), {
    enabled: canEdit,
  });
  const editor = useGrenadeLineupEditor({
    radars: Array.map(map?.radars ?? [], viewedRadarOf),
    landingSpots,
    filter: entry,
    onSaved: onClose,
  });

  return editor.isOpen ? (
    editor.dialog
  ) : (
    <GrenadeLineupGuide
      grenadeLineupId={entry.id}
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
      search={{
        radar: landingSpot.radarId,
        landingSpot: landingSpot.id,
        grenadeLineup: entry.id,
        side: entry.side,
        grenade: entry.grenade,
      }}
      className="block font-medium after:absolute after:inset-0"
    >
      <span className="block truncate">{entry.name}</span>
      <span className="block text-xs font-normal wrap-anywhere text-muted-foreground md:hidden">
        {landingSpot.name}
        <span className="mt-1 flex flex-wrap items-center gap-1">
          <SideIcon side={entry.side} className="size-4" />
          {sideNames[entry.side]} · <GrenadeIcon grenade={entry.grenade} className="size-4" />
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
    column.accessor((row) => sideNames[row.entry.side], {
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

export function GrenadeLineupsTable({
  profile,
}: {
  profile?: { memberId: string; emptyHint: string };
}) {
  const memberId = profile?.memberId;
  const access = useAccess();
  const [entries, details] = useQuery(
    queries.grenadeLineups.list(memberId === undefined ? {} : { memberId }),
  );
  const [filters, setFilters] = useState(defaults);
  const [guide, setGuide] = useState<GrenadeLineupRow>();
  const columns = useMemo(() => columnsOf(setGuide), []);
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
        name: search.trim().toLowerCase(),
        map: mapId,
        side: sideFilterValue(side),
        grenade: grenade === "all" ? "" : grenade,
      }),
    [search, mapId, side, grenade],
  );
  const hasCount = Array.isReadonlyArrayNonEmpty(available) || details.type === "complete";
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
  usePreloadGrenadeLineupMedia(pageGrenadeLineups);

  const canAdd = memberId === undefined && can(access, "grenadeLineup.create");
  const emptyHint = canAdd
    ? "Add your team’s first Grenade Lineup to a Map."
    : "Grenade Lineups your team adds show up here.";
  const Heading = memberId === undefined ? "h1" : "h2";

  return (
    <section className="space-y-3" aria-labelledby="grenade-lineups">
      <div className="flex items-center gap-3">
        <Heading id="grenade-lineups" className="mr-auto text-lg font-semibold">
          Grenade Lineups
        </Heading>
        {hasCount && (
          <span role="status" className="text-sm tabular-nums text-muted-foreground">
            {table.getRowModel().rows.length} of {available.length}
          </span>
        )}
        {canAdd && <AddGrenadeLineup />}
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
              <Button
                variant="outline"
                size="icon"
                className="size-10"
                aria-label="Reset filters"
                title="Reset filters"
                disabled={Array.isReadonlyArrayEmpty(columnFilters)}
                onClick={() => setFilters(defaults)}
              >
                <RotateCcwIcon className="size-4" />
              </Button>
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
      {guide && (
        <GuideDialog entry={guide.entry} mapId={guide.map.id} onClose={() => setGuide(undefined)} />
      )}
    </section>
  );
}
