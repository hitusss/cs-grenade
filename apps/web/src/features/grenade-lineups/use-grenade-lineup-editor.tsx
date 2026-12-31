import type { GrenadeLineupDraft } from "@cs-grenade/contracts/grenade-lineups";
import type { LandingSpot } from "@cs-grenade/sync";
import type { QueryResultDetails } from "@rocicorp/zero";
import type { GrenadeLineupFilter } from "./grenade-lineup-filter";
import type { RadarsUppermostFirst } from "@/features/maps/viewed-radar";

import { useQuery } from "@rocicorp/zero/react";
import { Effect, Option, Schema } from "effect";
import { useState } from "react";

import { queries, Rejection } from "@cs-grenade/sync";

import { useMutate } from "@/features/sync/use-mutate";
import { versionConflictOf } from "@/features/sync/version-conflict";
import { createOrUpdateGrenadeLineup } from "./create-or-update-grenade-lineup";
import {
  emptyGrenadeLineupFields,
  type GrenadeLineupEdit,
  GrenadeLineupFields,
} from "./grenade-lineup-form";
import { GrenadeLineupFormDialog } from "./grenade-lineup-form-dialog";
import { savedGrenadeLineupViewOf, type SavedGrenadeLineupView } from "./saved-grenade-lineup-view";

const Editing = Schema.TaggedUnion({
  Closed: {},
  Add: { fields: Schema.toType(GrenadeLineupFields) },
  Edit: {
    grenadeLineupId: Schema.String,
    expectedVersion: Schema.Int,
    fields: Schema.toType(GrenadeLineupFields),
  },
});
type Editing = typeof Editing.Type;

export function useGrenadeLineupEditor({
  radars,
  landingSpots,
  requiredData,
  filter,
  onSaved,
}: {
  radars: RadarsUppermostFirst;
  landingSpots: ReadonlyArray<LandingSpot>;
  requiredData: ReadonlyArray<QueryResultDetails>;
  filter: GrenadeLineupFilter;
  onSaved: (view: SavedGrenadeLineupView) => void;
}) {
  const [editing, setEditing] = useState<Editing>(() => Editing.cases.Closed.make({}));
  const isOpen = !Editing.guards.Closed(editing);
  const isEditing = Editing.guards.Edit(editing);
  const { mutateConfirmed } = useMutate();
  const [latest, latestDetails] = useQuery(
    isEditing && queries.grenadeLineups.byId({ id: editing.grenadeLineupId }),
  );
  const conflict = isEditing
    ? versionConflictOf(editing.expectedVersion, {
        latest: Option.fromUndefinedOr(latest),
        isComplete: latestDetails.type === "complete",
        deleted:
          "This Grenade Lineup was deleted after you started editing it. Copy anything you want to keep, then cancel.",
        stale: Rejection.cases.StaleGrenadeLineup.make({
          grenadeLineupId: editing.grenadeLineupId,
        }),
      })
    : Option.none();

  const save = Effect.fnUntraced(function* (draft: GrenadeLineupDraft) {
    if (Editing.guards.Closed(editing)) {
      return yield* Effect.interrupt;
    }

    const grenadeLineupId = yield* createOrUpdateGrenadeLineup(draft, {
      edited: Editing.guards.Edit(editing) ? Option.some(editing) : Option.none(),
      submit: mutateConfirmed,
    });
    onSaved(savedGrenadeLineupViewOf(draft, { grenadeLineupId, landingSpots, filter }));
  });

  const dialog = (
    <GrenadeLineupFormDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setEditing(Editing.cases.Closed.make({}));
        }
      }}
      title={isEditing ? "Edit Grenade Lineup" : "Add Grenade Lineup"}
      description="Place it on the Map, say how to throw it, and show it with images or a video."
      submitLabel={isEditing ? "Save changes" : "Add Grenade Lineup"}
      initial={Editing.match(editing, {
        Closed: () => emptyGrenadeLineupFields(filter),
        Add: ({ fields }) => fields,
        Edit: ({ fields }) => fields,
      })}
      radars={radars}
      landingSpots={landingSpots}
      requiredData={requiredData}
      conflict={conflict}
      onSave={save}
    />
  );

  return {
    add: () => setEditing(Editing.cases.Add.make({ fields: emptyGrenadeLineupFields(filter) })),
    edit: (grenadeLineupId: string, { expectedVersion, fields }: GrenadeLineupEdit) =>
      setEditing(Editing.cases.Edit.make({ grenadeLineupId, expectedVersion, fields })),
    isOpen,
    dialog,
  };
}
