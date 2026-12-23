import type { Map, Radar } from "@cs-grenade/sync";

import { Option } from "effect";
import { PencilIcon } from "lucide-react";
import { useState } from "react";

import { mutators, Rejection, rejectionMessage, versionOf } from "@cs-grenade/sync";

import { Button } from "@/components/ui/button";
import { useMutate } from "@/features/sync/use-mutate";
import { mapFieldsOf } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";

export function EditMapDialog({ map }: { map: Map & { readonly radars: ReadonlyArray<Radar> } }) {
  const { mutateConfirmed } = useMutate();
  const currentVersion = versionOf(map);
  const [expectedVersion, setExpectedVersion] = useState(currentVersion);
  const conflict =
    currentVersion === expectedVersion
      ? Option.none()
      : Option.some(rejectionMessage(Rejection.cases.StaleMap.make({ mapId: map.id })));

  return (
    <MapFormDialog
      title={`Edit ${map.name}`}
      description="Change the Map's name, logo or Radars."
      submitLabel="Save changes"
      trigger={
        <Button variant="outline">
          <PencilIcon /> Edit Map
        </Button>
      }
      initial={() => mapFieldsOf(map)}
      conflict={conflict}
      onOpen={() => setExpectedVersion(currentVersion)}
      onSave={(changes) =>
        mutateConfirmed(mutators.maps.update({ id: map.id, expectedVersion, ...changes }))
      }
    />
  );
}
