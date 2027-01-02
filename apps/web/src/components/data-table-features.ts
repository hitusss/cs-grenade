import type { ColumnFiltersState, RowData } from "@tanstack/react-table";
import type { Option } from "effect";

import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";
import { Array, pipe, Record } from "effect";

import { compareNames } from "@/lib/names";

const sortByText = (
  left: { readonly getValue: (columnId: string) => unknown },
  right: { readonly getValue: (columnId: string) => unknown },
  columnId: string,
) =>
  compareNames(
    globalThis.String(left.getValue(columnId)),
    globalThis.String(right.getValue(columnId)),
  );

export const dataTableFeatures = tableFeatures({
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortByText },
});

export const dataTableColumns = <TData extends RowData>() =>
  createColumnHelper<typeof dataTableFeatures, TData>();

export const activeColumnFilters = (
  values: globalThis.Record<string, Option.Option<string>>,
): ColumnFiltersState =>
  pipe(
    Record.getSomes(values),
    Record.toEntries,
    Array.map(([id, value]) => ({ id, value })),
  );
