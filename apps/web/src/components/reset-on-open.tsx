import type { ReactNode } from "react";

export function ResetOnOpen({ open, children }: { open: boolean; children: () => ReactNode }) {
  return open ? children() : null;
}
