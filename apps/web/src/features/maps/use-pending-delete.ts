import type { Mutation } from "@/features/sync/mutation";

import { Effect, Exit } from "effect";
import { useLayoutEffect, useRef, useState } from "react";

export function usePendingDelete(id: string) {
  const [deleting, setDeleting] = useState<string>();
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    setDeleting(undefined);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [id]);

  const confirmDelete = async (name: string, mutation: Mutation, onDeleted: () => void) => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setDeleting(name);
    const exit = await Effect.runPromiseExit(mutation, { signal: controller.signal });
    if (controller.signal.aborted) return;
    pending.current = null;
    setDeleting(undefined);
    if (Exit.isSuccess(exit)) onDeleted();
  };

  return { deleting, confirmDelete };
}
