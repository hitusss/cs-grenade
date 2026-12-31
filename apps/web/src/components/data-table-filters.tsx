import { RotateCcwIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function MatchCount({ matching, total }: { matching: number; total: number }) {
  return (
    <span role="status" className="text-sm tabular-nums text-muted-foreground">
      {matching} of {total}
    </span>
  );
}

export function ResetFiltersButton({
  disabled,
  onReset,
}: {
  disabled: boolean;
  onReset: () => void;
}) {
  return (
    <Button
      variant="outline"
      size="icon"
      className="size-10"
      aria-label="Reset filters"
      title="Reset filters"
      disabled={disabled}
      onClick={onReset}
    >
      <RotateCcwIcon className="size-4" />
    </Button>
  );
}
