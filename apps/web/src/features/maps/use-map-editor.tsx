import type { Map, Radar } from "@cs-grenade/sync";
import type { MapFields } from "./map-form";

import { Option } from "effect";
import { useState } from "react";

import { Rejection, versionOf } from "@cs-grenade/sync";

import { useMutate } from "@/features/sync/use-mutate";
import { versionConflictOf } from "@/features/sync/version-conflict";
import { updateMap } from "./map-actions";
import { mapFieldsOf } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";

interface EditedMap {
  readonly mapId: string;
  readonly name: string;
  readonly expectedVersion: number;
  readonly fields: MapFields;
}

export function useMapEditor({
  mapId,
  latest,
  isComplete,
}: {
  readonly mapId: string;
  readonly latest: Option.Option<Map>;
  readonly isComplete: boolean;
}) {
  const { mutateConfirmed } = useMutate();
  const [opened, setOpened] = useState(Option.none<EditedMap>());
  const edited = Option.filter(opened, (map) => map.mapId === mapId);

  const dialog = Option.isSome(edited) && (
    <MapFormDialog
      title={`Edit ${edited.value.name}`}
      description="Change the Map's name, logo or Radars."
      submitLabel="Save changes"
      initial={edited.value.fields}
      conflict={versionConflictOf(edited.value.expectedVersion, {
        latest,
        isComplete,
        deleted:
          "This Map was deleted after you started editing it. Copy anything you want to keep, then cancel.",
        stale: Rejection.cases.StaleMap.make({ mapId }),
      })}
      onClose={() => setOpened(Option.none())}
      onSave={(changes) =>
        mutateConfirmed(
          updateMap(mapId, { changes, expectedVersion: edited.value.expectedVersion }),
        )
      }
    />
  );

  return {
    edit: (map: Map & { readonly radars: ReadonlyArray<Radar> }) =>
      setOpened(
        Option.some({
          mapId: map.id,
          name: map.name,
          expectedVersion: versionOf(map),
          fields: mapFieldsOf(map),
        }),
      ),
    dialog,
  };
}
