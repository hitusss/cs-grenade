import type { ReactNode } from "react";
import type { SubmitStatus } from "@/lib/submit-status";

import { SubmitFailure } from "@/components/submit-failure";
import { PermissionState } from "@/features/access/permission-state";

export function SettingsPage({
  title,
  description,
  allowed,
  actions,
  status,
  children,
}: {
  title: string;
  description: string;
  allowed: boolean;
  actions?: ReactNode;
  status: SubmitStatus;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {allowed && actions}
      </div>
      <SubmitFailure status={status} />
      {allowed ? children : <PermissionState action={`view ${title}`} />}
    </div>
  );
}
