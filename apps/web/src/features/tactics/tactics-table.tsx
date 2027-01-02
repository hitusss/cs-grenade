import type { Side } from "@cs-grenade/contracts/sides";
import type { Map, Tactic } from "@cs-grenade/sync";
import type { ProfileContributions } from "@/features/members/profile-contributions";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { Array, Option, pipe, String } from "effect";
import { PlusIcon, WaypointsIcon } from "lucide-react";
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
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTablePages } from "@/components/use-table-pages";
import { useAccess } from "@/features/access/access-provider";
import { MapName } from "@/features/maps/map-name";
import { MapPicker } from "@/features/maps/map-picker";
import { useMapFilter } from "@/features/maps/use-map-filter";
import { sideLabels } from "@/features/sides/labels";
import { activeSideOf, matchesSide } from "@/features/sides/side-filter";
import { SideIcon } from "@/features/sides/side-icon";
import { SidePicker } from "@/features/sides/side-picker";
import { EmptyResult } from "@/features/sync/empty-result";
import { isComplete } from "@/features/sync/is-complete";
import { cn } from "@/lib/utils";

interface TacticRow {
  readonly entry: Tactic;
  readonly map: Map;
}

interface Filters {
  readonly search: string;
  readonly mapId: Option.Option<string>;
  readonly side: Side;
}

const defaults: Filters = { search: "", mapId: Option.none(), side: "any" };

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
  column.accessor((row) => sideLabels[row.entry.side], {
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

export function TacticsTable({ profile }: { profile?: ProfileContributions }) {
  const memberId = profile?.memberId;
  const access = useAccess();
  const [entries, details] = useQuery(
    queries.tactics.list(memberId === undefined ? {} : { memberId }),
  );
  const [filters, setFilters] = useState(defaults);
  const { search, side } = filters;
  const available = useMemo(
    () =>
      pipe(
        entries,
        Array.map((entry) =>
          Option.map(Option.fromNullishOr(entry.map), (map) => ({ entry, map })),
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
      }),
    [search, mapId, side],
  );
  const hasCount = Array.isReadonlyArrayNonEmpty(available) || isComplete(details);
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
    ? "Add your team's first Tactic."
    : "Tactics your team adds show up here.";
  const Heading = memberId === undefined ? "h1" : "h2";

  return (
    <section aria-labelledby="tactics" className="space-y-3">
      <div className="flex items-center gap-3">
        <Heading
          id="tactics"
          className={cn("mr-auto", profile ? "text-lg font-semibold" : "text-2xl font-bold")}
        >
          Tactics
        </Heading>
        {hasCount && (
          <MatchCount matching={table.getRowModel().rows.length} total={available.length} />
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
              <ResetFiltersButton
                disabled={Array.isReadonlyArrayEmpty(columnFilters)}
                onReset={() => setFilters(defaults)}
              />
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
