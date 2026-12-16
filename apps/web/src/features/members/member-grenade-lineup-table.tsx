import type { GrenadeLineup, LandingSpot, Map as GameMap } from "@cs-grenade/sync";

import { Link } from "@tanstack/react-router";
import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon } from "lucide-react";
import { useState } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { GrenadeIcon, SideIcon } from "@/features/grenade-lineups/grenade-icon";
import { sideNames } from "@/features/grenade-lineups/grenade-lineup-filter";
import { grenadeLabels } from "@/features/grenade-lineups/labels";
import { MapLogo } from "@/features/maps/map-logo";
import { MemberGrenadeLineupGuide } from "./member-grenade-lineup-guide";

interface ProfileRow {
  entry: GrenadeLineup;
  landingSpot: LandingSpot;
  map: GameMap;
}

const features = tableFeatures({
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});
const column = createColumnHelper<typeof features, ProfileRow>();

export function MapName({ map }: { map: GameMap }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <MapLogo mediaId={map.logoMediaId} className="size-6" />
      <span className="truncate">{map.name}</span>
    </span>
  );
}

function NameLink({ entry, landingSpot, map }: ProfileRow) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Link
        aria-haspopup="dialog"
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          setOpen(true);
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
      {open && (
        <MemberGrenadeLineupGuide entry={entry} mapId={map.id} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

const columns = column.columns([
  column.accessor((row) => row.entry.name, {
    id: "name",
    header: "Name",
    sortFn: "text",
    cell: ({ row }) => <NameLink {...row.original} />,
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
    filterFn: (row, _, side) =>
      row.original.entry.side === "any" || row.original.entry.side === side,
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

export function useMemberTable(data: ProfileRow[], columnFilters: { id: string; value: string }[]) {
  return useTable({
    features,
    columns,
    data,
    getRowId: (row) => row.entry.id,
    state: { columnFilters },
    initialState: { sorting: [{ id: "map", desc: false }] },
  });
}

const columnStyles: Record<string, string> = {
  name: "w-2/3 md:w-1/3",
  landingSpot: "hidden md:table-cell",
  side: "hidden w-32 md:table-cell",
  grenade: "hidden w-32 md:table-cell",
};

export function MemberGrenadeLineupTable({ table }: { table: ReturnType<typeof useMemberTable> }) {
  const rows = table.getRowModel().rows;
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table className="table-fixed text-left text-sm" aria-label="Grenade Lineups">
        <TableHeader className="bg-muted/60 text-xs">
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const Icon =
                  sorted === "asc"
                    ? ArrowUpIcon
                    : sorted === "desc"
                      ? ArrowDownIcon
                      : ArrowUpDownIcon;
                return (
                  <TableHead
                    key={header.id}
                    className={columnStyles[header.column.id]}
                    aria-sort={
                      sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined
                    }
                  >
                    <button
                      type="button"
                      className="flex h-full w-full items-center gap-1 px-1 text-muted-foreground hover:text-foreground"
                      onClick={header.column.getToggleSortingHandler()}
                    >
                      <table.FlexRender header={header} />
                      <Icon className="size-3 shrink-0" />
                    </button>
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} className="relative focus-within:bg-muted/60">
              {row.getAllCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={`p-3 wrap-anywhere whitespace-normal ${columnStyles[cell.column.id] ?? ""}`}
                >
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="p-8 text-center whitespace-normal text-muted-foreground"
              >
                No Grenade Lineups match these filters.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
