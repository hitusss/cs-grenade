import type { ComponentProps } from "react";

import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

// Lexical is only needed once a description is shown or written, so it loads then.
const LexicalEditor = lazy(() =>
  import("./markdown-editor").then((module) => ({ default: module.MarkdownEditor })),
);
const LexicalView = lazy(() =>
  import("./markdown-view").then((module) => ({ default: module.MarkdownView })),
);

/** A rich text editor that reads and writes Markdown. See `./markdown-editor`. */
export function MarkdownEditor(props: ComponentProps<typeof LexicalEditor>) {
  return (
    <Suspense fallback={<Skeleton className="h-36 w-full" />}>
      <LexicalEditor {...props} />
    </Suspense>
  );
}

/** Shows Markdown written in a `MarkdownEditor`. See `./markdown-view`. */
export function MarkdownView(props: ComponentProps<typeof LexicalView>) {
  return (
    <Suspense fallback={<Skeleton className="h-16 w-full" />}>
      <LexicalView {...props} />
    </Suspense>
  );
}
