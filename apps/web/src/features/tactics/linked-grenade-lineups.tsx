import type { Mention } from "@/components/markdown/mentions";

import { Array, Option } from "effect";
import { CrosshairIcon, XIcon } from "lucide-react";

import { maxTacticGrenadeLineups } from "@cs-grenade/contracts/tactics";

import { ContentState } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import { GrenadeLineupPicker } from "@/features/grenade-lineups/grenade-lineup-picker";

export function LinkedGrenadeLineups({
  mentions,
  linkedIds,
  addedIds,
  onAdd,
  onRemove,
  onOpen,
}: {
  mentions: ReadonlyArray<Mention>;
  linkedIds: ReadonlySet<string>;
  addedIds: Option.Option<ReadonlyArray<string>>;
  onAdd: (grenadeLineupId: string) => void;
  onRemove: (grenadeLineupId: string) => void;
  onOpen: (grenadeLineupId: string) => void;
}) {
  const linked = Array.filter(mentions, ({ id }) => linkedIds.has(id));
  const atLimit = Option.exists(addedIds, (ids) => ids.length >= maxTacticGrenadeLineups);
  const unlinked = Array.filter(mentions, ({ id }) => !linkedIds.has(id));

  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <h2 className="text-sm font-semibold">Grenade Lineups</h2>
      {Option.isSome(addedIds) && (
        <GrenadeLineupPicker options={unlinked} onAdd={onAdd} disabled={atLimit} />
      )}
      {atLimit && (
        <p role="alert" className="text-sm text-muted-foreground">
          You reached the limit of {maxTacticGrenadeLineups} added Grenade Lineups. Remove one
          before adding another.
        </p>
      )}
      {Array.map(linked, (grenadeLineup) => (
        <div key={grenadeLineup.id} className="flex items-center justify-between gap-2">
          <Button
            variant="link"
            className="h-auto min-w-0 flex-wrap justify-start px-0 whitespace-normal"
            onClick={() => onOpen(grenadeLineup.id)}
          >
            {grenadeLineup.name}
            <span className="text-xs text-muted-foreground">{grenadeLineup.detail}</span>
          </Button>
          {Option.isSome(addedIds) &&
            (Array.contains(addedIds.value, grenadeLineup.id) ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${grenadeLineup.name}`}
                onClick={() => onRemove(grenadeLineup.id)}
              >
                <XIcon />
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">Mentioned</span>
            ))}
        </div>
      ))}
      {Option.isNone(addedIds) && linkedIds.size === 0 && (
        <ContentState icon={CrosshairIcon} title="No Grenade Lineups linked." />
      )}
    </div>
  );
}
