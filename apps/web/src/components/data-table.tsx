import type { ColumnFiltersState, ReactTable, RowData } from "@tanstack/react-table";

import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_text,
  tableFeatures,
} from "@tanstack/react-table";
import { Array, Record, pipe } from "effect";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon, SearchIcon } from "lucide-react";

import { ContentState } from "@/components/content-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const dataTableFeatures = tableFeatures({
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text },
});

export const dataTableColumns = <TData extends RowData>() =>
  createColumnHelper<typeof dataTableFeatures, TData>();

export const activeColumnFilters = (
  values: globalThis.Record<string, string>,
): ColumnFiltersState =>
  pipe(
    Record.toEntries(values),
    Array.filter(([, value]) => value !== ""),
    Array.map(([id, value]) => ({ id, value })),
  );

const sortIndicators = {
  asc: { Icon: ArrowUpIcon, ariaSort: "ascending" },
  desc: { Icon: ArrowDownIcon, ariaSort: "descending" },
  none: { Icon: ArrowUpDownIcon, ariaSort: undefined },
} as const;

export function DataTable<TData extends RowData>({
  table,
  label,
  noMatchesTitle,
  columnStyles = {},
}: {
  table: ReactTable<typeof dataTableFeatures, TData>;
  label: string;
  noMatchesTitle: string;
  columnStyles?: globalThis.Record<string, string>;
}) {
  const rows = table.getRowModel().rows;
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table className="table-fixed text-left text-sm" aria-label={label}>
        <TableHeader className="bg-muted/60 text-xs">
          {Array.map(table.getHeaderGroups(), (group) => (
            <TableRow key={group.id}>
              {Array.map(group.headers, (header) => {
                const { Icon, ariaSort } = sortIndicators[header.column.getIsSorted() || "none"];

                return (
                  <TableHead
                    key={header.id}
                    className={columnStyles[header.column.id]}
                    aria-sort={ariaSort}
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
          {Array.map(rows, (row) => (
            <TableRow key={row.id} className="relative focus-within:bg-muted/60">
              {Array.map(row.getAllCells(), (cell) => (
                <TableCell
                  key={cell.id}
                  className={`p-3 wrap-anywhere whitespace-normal ${columnStyles[cell.column.id] ?? ""}`}
                >
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
          {Array.isReadonlyArrayEmpty(rows) && (
            <TableRow>
              <TableCell colSpan={table.getAllLeafColumns().length} className="whitespace-normal">
                <ContentState
                  icon={SearchIcon}
                  title={noMatchesTitle}
                  hint="Try a different search or reset the filters."
                />
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
