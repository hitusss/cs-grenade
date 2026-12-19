import type { ReactNode } from "react";

import { LoaderCircleIcon, LockKeyholeIcon, type LucideIcon } from "lucide-react";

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

export function PermissionState({ action }: { action: string }) {
  return (
    <ContentState
      icon={LockKeyholeIcon}
      title="Access restricted"
      hint={`You don’t have permission to ${action}.`}
    />
  );
}
