import { Button } from "@/components/ui/button";

export function DeletedTacticContent({
  hasDeletedGrenadeLineups,
  hasDeletedDrawings,
  onRemoveGrenadeLineups,
  onRemoveDrawings,
}: {
  hasDeletedGrenadeLineups: boolean;
  hasDeletedDrawings: boolean;
  onRemoveGrenadeLineups: () => void;
  onRemoveDrawings: () => void;
}) {
  return (
    <>
      {hasDeletedGrenadeLineups && (
        <DeletedContentAlert
          message="Grenade Lineups you added were deleted. Remove them to save this Tactic."
          removeLabel="Remove deleted Grenade Lineups"
          onRemove={onRemoveGrenadeLineups}
        />
      )}
      {hasDeletedDrawings && (
        <DeletedContentAlert
          message="Some drawings are on a Radar that was deleted. Remove them to save this Tactic."
          removeLabel="Remove drawings on deleted Radars"
          onRemove={onRemoveDrawings}
        />
      )}
    </>
  );
}

function DeletedContentAlert({
  message,
  removeLabel,
  onRemove,
}: {
  message: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      <p role="alert">{message}</p>
      <Button variant="outline" size="sm" onClick={onRemove}>
        {removeLabel}
      </Button>
    </div>
  );
}
