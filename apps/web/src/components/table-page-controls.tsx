import { Array } from "effect";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { pageSizes } from "./table-page-size";

export function TablePageControls({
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
            className="text-sm text-foreground tabular-nums data-[size=default]:h-8"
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
      <span aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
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
