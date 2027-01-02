import type { ReactTable, Row, RowData } from "@tanstack/react-table";
import type { dataTableFeatures } from "./data-table-features";

import { Array, Option } from "effect";
import { useMemo, useState } from "react";

import { savePageSize, usePageSize } from "./table-page-size";

export interface TablePages<TData extends RowData> {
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
    () => Option.getOrElse(Array.get(pages, pageIndex), () => []),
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
