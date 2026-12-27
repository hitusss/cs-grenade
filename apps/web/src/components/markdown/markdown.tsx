import type { ComponentProps } from "react";

import { CatchBoundary, lazyRouteComponent } from "@tanstack/react-router";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";

const LexicalEditor = lazyRouteComponent(() => import("./markdown-editor"), "MarkdownEditor");

export const preloadMarkdownEditor = () => LexicalEditor.preload?.();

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
    <CatchBoundary
      getResetKey={() => props.markdown}
      errorComponent={() => <p className="wrap-anywhere whitespace-pre-wrap">{props.markdown}</p>}
    >
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <LexicalView {...props} />
      </Suspense>
    </CatchBoundary>
  );
}
