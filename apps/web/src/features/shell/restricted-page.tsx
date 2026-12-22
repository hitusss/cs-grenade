import { PermissionState } from "@/features/access/permission-state";

export function RestrictedPage({ title, action }: { title: string; action?: string }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      <PermissionState action={action ?? `view ${title}`} />
    </div>
  );
}
