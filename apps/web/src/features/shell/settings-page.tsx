import type { ReactNode } from "react";

export function SettingsPage({
  title,
  description,
  allowed,
  actions,
  error,
  children,
}: {
  title: string;
  description: string;
  allowed: boolean;
  actions?: ReactNode;
  error?: string | undefined;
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
      {error !== undefined && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {allowed ? (
        children
      ) : (
        <p className="text-sm text-muted-foreground">
          You don’t have permission to view this page.
        </p>
      )}
    </div>
  );
}
