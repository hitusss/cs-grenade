import type { ComponentProps } from "react";

import { lazyRouteComponent } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

const LexicalEditor = lazy(() =>
  import("./markdown-editor").then((module) => ({
    default: module.MarkdownEditor,
  })),
);

const LexicalView = lazyRouteComponent(() => import("./markdown-view"), "MarkdownView");

export const preloadMarkdownView = () => LexicalView.preload?.();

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
