import type { ComponentProps, ReactNode } from "react";

import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export type MediaTabValue = "images" | "video";

/** The Images / Video switch of a Grenade Lineup, in its guide and its form. */
export function MediaTabsList({ className, ...props }: ComponentProps<typeof TabsList>) {
  return <TabsList className={cn("h-8! rounded-md bg-secondary p-0", className)} {...props} />;
}

export function MediaTab({
  value,
  count,
  children,
}: {
  value: MediaTabValue;
  /** How many there are, shown beside the label when there are any. */
  count?: number | undefined;
  children: ReactNode;
}) {
  return (
    <TabsTrigger
      value={value}
      className="group/media-tab h-full rounded-none px-4 text-secondary-foreground first:rounded-l-md last:rounded-r-md data-active:bg-primary! data-active:text-primary-foreground!"
    >
      {children}
      {count !== undefined && count > 0 && (
        <>
          <span
            aria-hidden
            className="rounded-sm bg-primary/20 px-1 text-[0.625rem] tabular-nums group-data-active/media-tab:bg-black/20"
          >
            {count}
          </span>
          <span className="sr-only">({count})</span>
        </>
      )}
    </TabsTrigger>
  );
}
