import type { Side } from "@cs-grenade/contracts/sides";
import type { Map as GameMap, Tactic } from "@cs-grenade/sync";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { Array, Option, pipe } from "effect";
import { PlusIcon, RotateCcwIcon, WaypointsIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { can, queries } from "@cs-grenade/sync";

import { ContentState } from "@/components/content-state";
import {
  activeColumnFilters,
  DataTable,
  dataTableColumns,
  dataTableFeatures,
  useTablePages,
} from "@/components/data-table";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccess } from "@/features/access/access-provider";
import { MapName } from "@/features/maps/map-name";
import { MapPicker } from "@/features/maps/map-picker";
import { useMapFilter } from "@/features/maps/use-map-filter";
import { RestrictedPage } from "@/features/shell/restricted-page";
import { sideNames } from "@/features/sides/labels";
import { matchesSide, sideFilterValue } from "@/features/sides/side-filter";
import { SideIcon } from "@/features/sides/side-icon";
import { SidePicker } from "@/features/sides/side-picker";
import { EmptyResult } from "@/features/sync/empty-result";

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

interface TacticRow {
  entry: Tactic & { side: Side };
  map: GameMap;
}

interface Filters {
  search: string;
  mapId: string;
  side: Side;
}

const defaults: Filters = { search: "", mapId: "", side: "any" };

const column = dataTableColumns<TacticRow>();

const columns = column.columns([
  column.accessor((row) => row.entry.name, {
    id: "name",
    header: "Name",
    sortFn: "text",
    cell: ({ row }) => (
      <Link
        className="block font-medium after:absolute after:inset-0"
        to="/tactics/$tacticId"
        params={{ tacticId: row.original.entry.id }}
      >
        {row.original.entry.name}
      </Link>
    ),
    filterFn: (row, _, query: string) => row.original.entry.name.toLowerCase().includes(query),
  }),
  column.accessor((row) => row.map.name, {
    id: "map",
    header: "Map",
    sortFn: "text",
    cell: ({ row }) => <MapName map={row.original.map} />,
    filterFn: (row, _, id) => row.original.map.id === id,
  }),
  column.accessor((row) => sideNames[row.entry.side], {
    id: "side",
    header: "Side",
    sortFn: "text",
    filterFn: (row, _, side: Side) => matchesSide({ filter: side, side: row.original.entry.side }),
    cell: ({ row, getValue }) => (
      <span className="flex items-center gap-2">
        <SideIcon side={row.original.entry.side} className="size-5" />
        {getValue()}
      </span>
    ),
  }),
]);

const columnStyles: globalThis.Record<string, string> = {
  side: "w-32",
};

export function TacticsTable({ profile }: { profile?: { memberId: string; emptyHint: string } }) {
  const memberId = profile?.memberId;
  const access = useAccess();
  const [entries, details] = useQuery(
    queries.tactics.list(memberId === undefined ? {} : { memberId }),
  );
  const [filters, setFilters] = useState(defaults);
  const { search, side } = filters;
  const available = useMemo(
    () =>
      Array.flatMap(entries, (entry) =>
        pipe(
          Option.fromNullishOr(entry.map),
          Option.map((map) => ({ entry: { ...entry, side: entry.side ?? "any" }, map })),
          Option.toArray,
        ),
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
      }),
    [search, mapId, side],
  );
  const hasCount = Array.isReadonlyArrayNonEmpty(available) || details.type === "complete";
  const table = useTable({
    features: dataTableFeatures,
    data: available,
    getRowId: (row) => row.entry.id,
    enableSortingRemoval: false,
    state: { columnFilters },
    columns,
    initialState: { sorting: [{ id: "name", desc: false }] },
  });
  const pages = useTablePages(table);

  const emptyHint = can(access, "tactic.create")
    ? "Add your team’s first Tactic."
    : "Tactics your team adds show up here.";
  const Heading = memberId === undefined ? "h1" : "h2";

  return (
    <section aria-labelledby="tactics" className="space-y-3">
      <div className="flex items-center gap-3">
        <Heading id="tactics" className="mr-auto text-lg font-semibold">
          Tactics
        </Heading>
        {hasCount && (
          <span role="status" className="text-sm tabular-nums text-muted-foreground">
            {table.getRowModel().rows.length} of {available.length}
          </span>
        )}
        {memberId === undefined && can(access, "tactic.create") && (
          <Link className={buttonVariants()} to="/tactics/new">
            <PlusIcon />
            Add Tactic
          </Link>
        )}
      </div>
      {Array.match(available, {
        onEmpty: () => (
          <EmptyResult details={details} loadingLabel="Loading Tactics…" subject="Tactics">
            <ContentState
              icon={WaypointsIcon}
              title="No Tactics yet"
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
                placeholder="Search Tactics by name"
                aria-label="Search Tactics by name"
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
              label="Tactics"
              noMatchesTitle="No Tactics match these filters."
              columnStyles={columnStyles}
            />
          </>
        ),
      })}
    </section>
  );
}
