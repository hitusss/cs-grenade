import type { ComponentProps } from "react";

import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

const LexicalEditor = lazy(() =>
  import("./markdown-editor").then((module) => ({ default: module.MarkdownEditor })),
);
const LexicalView = lazy(() =>
  import("./markdown-view").then((module) => ({ default: module.MarkdownView })),
);

export function MarkdownEditor(props: ComponentProps<typeof LexicalEditor>) {
  return (
    <Suspense fallback={<Skeleton className="h-36 w-full" />}>
      <LexicalEditor {...props} />
    </Suspense>
  );
}

export function MarkdownView(props: ComponentProps<typeof LexicalView>) {
  return (
    <Suspense fallback={<Skeleton className="h-16 w-full" />}>
      <LexicalView {...props} />
    </Suspense>
  );
}
