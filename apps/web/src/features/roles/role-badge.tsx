import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export const defaultRoleColor = "#99aab5";

export function RoleDot({ color, className }: { color: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: color ?? defaultRoleColor }}
    />
  );
}

export function RoleBadge({
  role,
  children,
}: {
  role: { name: string; color: string | null };
  children?: ReactNode;
}) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-md border border-border bg-input/20 px-2 text-xs dark:bg-input/30">
      <RoleDot color={role.color} />
      <span className="max-w-40 truncate">{role.name}</span>
      {children}
    </span>
  );
}
