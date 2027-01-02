import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { LoaderCircleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

function StatePanel({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="mx-auto flex w-full max-w-5xl flex-col items-center gap-2 rounded-lg border border-dashed p-10 text-center"
    >
      {children}
    </div>
  );
}

export function LoadingState({ label }: { label: string }) {
  return (
    <StatePanel>
      <LoaderCircleIcon className="size-6 text-muted-foreground motion-safe:animate-spin" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </StatePanel>
  );
}

export function LoadFailure({ subject, onRetry }: { subject: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm text-destructive">
        Could not load {subject} because the server could not answer the request. Try again.
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function FailedState({ subject, onRetry }: { subject: string; onRetry: () => void }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl justify-center rounded-lg border border-dashed p-10">
      <LoadFailure subject={subject} onRetry={onRetry} />
    </div>
  );
}

export function ContentState({
  icon: Icon,
  title,
  hint,
  heading: Heading = "p",
}: {
  icon: LucideIcon;
  title: string;
  hint?: string;
  heading?: "p" | "h1";
}) {
  return (
    <StatePanel>
      <Icon className="size-6 text-muted-foreground" />
      <Heading className="text-sm font-medium">{title}</Heading>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </StatePanel>
  );
}
