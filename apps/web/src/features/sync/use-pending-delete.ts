import type { Mutation } from "./mutation";

import { Effect, Exit, Schema } from "effect";
import { useLayoutEffect, useRef, useState } from "react";

export const Deletion = Schema.TaggedUnion({
  Idle: {},
  Deleting: { name: Schema.String },
});
export type Deletion = typeof Deletion.Type;

const notDeleting = Deletion.cases.Idle.make({});

export function usePendingDelete(id: string) {
  const [deletion, setDeletion] = useState<Deletion>(notDeleting);
  const lifetime = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setDeletion(notDeleting);

    return () => {
      lifetime.current = null;
      controller.abort();
    };
  }, [id]);

  const confirmDelete = async ({
    name,
    mutation,
    onDeleted,
  }: {
    readonly name: string;
    readonly mutation: Mutation;
    readonly onDeleted: () => void;
  }) => {
    const signal = lifetime.current?.signal;
    if (!signal || Deletion.guards.Deleting(deletion)) {
      return;
    }

    setDeletion(Deletion.cases.Deleting.make({ name }));

    const exit = await Effect.runPromiseExit(mutation, { signal });
    if (signal.aborted) {
      return;
    }

    setDeletion(notDeleting);

    if (Exit.isSuccess(exit)) {
      onDeleted();
    }
  };

  return { deletion, confirmDelete };
}
