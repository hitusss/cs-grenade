import type { ReactTable, RowData } from "@tanstack/react-table";
import type { dataTableFeatures } from "./data-table-features";
import type { TablePages } from "./use-table-pages";

import { Array } from "effect";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, SearchIcon } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ContentState } from "./content-state";
import { TablePageControls } from "./table-page-controls";
import { smallestPageSize } from "./table-page-size";

const sortIndicators = {
  asc: { Icon: ArrowUpIcon, ariaSort: "ascending" },
  desc: { Icon: ArrowDownIcon, ariaSort: "descending" },
  none: { Icon: ArrowUpDownIcon, ariaSort: undefined },
} as const;

export function DataTable<TData extends RowData>({
  table,
  pages,
  label,
  noMatchesTitle,
  columnStyles = {},
}: {
  table: ReactTable<typeof dataTableFeatures, TData>;
  pages: TablePages<TData>;
  label: string;
  noMatchesTitle: string;
  columnStyles?: globalThis.Record<string, string>;
}) {
  return (
    <div className="space-y-3">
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
            {Array.map(pages.rows, (row) => (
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
            {Array.isReadonlyArrayEmpty(pages.rows) && (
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
      {table.getRowModel().rows.length > smallestPageSize && (
        <TablePageControls
          label={`${label} pages`}
          pageIndex={pages.pageIndex}
          pageCount={pages.pageCount}
          pageSize={pages.pageSize}
          onPageChange={pages.showPage}
          onPageSizeChange={pages.resizePages}
        />
      )}
    </div>
  );
}
