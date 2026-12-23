import type { ColumnFiltersState, ReactTable, Row, RowData } from "@tanstack/react-table";

import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_text,
  tableFeatures,
} from "@tanstack/react-table";
import { Array, Option, Record, pipe } from "effect";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
} from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";

import { ContentState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

interface TablePages<TData extends RowData> {
  readonly rows: ReadonlyArray<Row<typeof dataTableFeatures, TData>>;
  readonly pageIndex: number;
  readonly pageCount: number;
  readonly pageSize: number;
  readonly showPage: (pageIndex: number) => void;
  readonly resizePages: (pageSize: number) => void;
}

export function useTablePages<TData extends RowData>(
  table: ReactTable<typeof dataTableFeatures, TData>,
): TablePages<TData> {
  const { columnFilters, sorting } = table.state;
  const [picked, setPicked] = useState({ firstRow: 0, columnFilters, sorting });
  const pageSize = usePageSize();
  const matchingRows = table.getRowModel().rows;
  const pages = useMemo(() => Array.chunksOf(matchingRows, pageSize), [matchingRows, pageSize]);
  const isSameView = picked.columnFilters === columnFilters && picked.sorting === sorting;
  const lastPageIndex = Math.max(0, pages.length - 1);
  const pageIndex = isSameView
    ? Math.min(Math.floor(picked.firstRow / pageSize), lastPageIndex)
    : 0;
  const rows = useMemo(
    () =>
      pipe(
        Array.get(pages, pageIndex),
        Option.getOrElse(() => []),
      ),
    [pages, pageIndex],
  );
  const showPage = (pageIndex: number) =>
    setPicked({ firstRow: pageIndex * pageSize, columnFilters, sorting });
  const resizePages = (nextPageSize: number) => {
    showPage(pageIndex);
    savePageSize(nextPageSize);
  };

  return { rows, pageIndex, pageCount: pages.length, pageSize, showPage, resizePages };
}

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
        <PageControls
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

const smallestPageSize = 10;

const defaultPageSize = 25;

const pageSizes = [smallestPageSize, defaultPageSize, 50, 100];

const storageKey = "table-page-size";

const listeners = new globalThis.Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

const savedPageSize = () => {
  const saved = localStorage.getItem(storageKey);

  return pipe(
    pageSizes,
    Array.findFirst((size) => globalThis.String(size) === saved),
    Option.getOrElse(() => defaultPageSize),
  );
};

const savePageSize = (pageSize: number) => {
  localStorage.setItem(storageKey, globalThis.String(pageSize));
  listeners.forEach((listener) => listener());
};

function usePageSize() {
  return useSyncExternalStore(subscribe, savedPageSize, () => defaultPageSize);
}

function PageControls({
  label,
  pageIndex,
  pageCount,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  label: string;
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  onPageChange: (pageIndex: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-end gap-3">
      <div className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
        <span aria-hidden>Rows per page</span>
        <Select
          value={pageSize}
          onValueChange={(size) => {
            if (size !== null) {
              onPageSizeChange(size);
            }
          }}
        >
          <SelectTrigger
            aria-label="Rows per page"
            className="text-sm tabular-nums text-foreground data-[size=default]:h-8"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent
            alignItemWithTrigger={false}
            align="start"
            className="min-w-20 bg-popover p-1"
          >
            {Array.map(pageSizes, (size) => (
              <SelectItem key={size} value={size} className="text-sm tabular-nums">
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">
        Page {pageIndex + 1} of {pageCount}
      </span>
      <div className="flex gap-1">
        <Button
          variant="outline"
          size="icon-lg"
          aria-label="Previous page"
          title="Previous page"
          disabled={pageIndex === 0}
          onClick={() => onPageChange(pageIndex - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-lg"
          aria-label="Next page"
          title="Next page"
          disabled={pageIndex === pageCount - 1}
          onClick={() => onPageChange(pageIndex + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </nav>
  );
}
