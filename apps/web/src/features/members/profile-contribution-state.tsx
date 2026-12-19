import { CrosshairIcon, LoaderCircleIcon, WaypointsIcon } from "lucide-react";

export function ProfileContributionState({
  title,
  hint,
  loading,
}: {
  title: "Grenade Lineups" | "Tactics";
  hint: string;
  loading: boolean;
}) {
  const Icon = title === "Grenade Lineups" ? CrosshairIcon : WaypointsIcon;
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-10 text-center"
    >
      {loading ? (
        <>
          <LoaderCircleIcon className="size-6 text-muted-foreground motion-safe:animate-spin" />
          <p className="text-sm text-muted-foreground">Loading {title}…</p>
        </>
      ) : (
        <>
          <Icon className="size-6 text-muted-foreground" />
          <p className="text-sm font-medium">No {title} yet</p>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </>
      )}
    </div>
  );
}
