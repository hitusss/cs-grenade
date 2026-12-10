import { useQuery } from "@rocicorp/zero/react";
import { useNavigate } from "@tanstack/react-router";
import { PencilIcon, TrashIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { mediaUrl } from "@cs-grenade/contracts/media";
import { can, mutators, queries } from "@cs-grenade/sync";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/features/access/access-provider";
import { useMutate } from "@/features/sync/use-mutate";
import { mapFieldsOf } from "./map-form";
import { MapFormDialog } from "./map-form-dialog";
import { MapLogo } from "./map-logo";
import { MapView } from "./map-view";
import { NoMapAccess } from "./no-map-access";

export function MapPage({
  mapId,
  radarId,
  onRadarChange,
}: {
  mapId: string;
  radarId: string | undefined;
  onRadarChange: (radarId: string) => void;
}) {
  const access = useAccess();
  const [map, details] = useQuery(queries.maps.byId({ id: mapId }));
  const { mutateConfirmed, error } = useMutate();
  const navigate = useNavigate();
  // The name of the Map being deleted. It disappears locally right away, but this page
  // stays until the server agrees, so a refusal shows here instead of on the next page.
  const [deleting, setDeleting] = useState<string>();
  const shownMapId = useRef<string | undefined>(mapId);
  useEffect(() => {
    shownMapId.current = mapId;
    return () => {
      shownMapId.current = undefined;
    };
  }, [mapId]);

  if (!can(access, "map.read")) return <NoMapAccess />;

  if (map === undefined && deleting !== undefined) {
    return <p className="text-sm text-muted-foreground">Deleting {deleting}…</p>;
  }

  if (map === undefined) {
    return details.type === "complete" ? (
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Map not found</h1>
        <p className="text-sm text-muted-foreground">It may have been deleted.</p>
      </div>
    ) : null;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <MapLogo mediaId={map.logoMediaId} className="size-10" />
          <h1 className="truncate text-2xl font-bold">{map.name}</h1>
        </div>
        <div className="flex gap-2">
          {can(access, "map.update") && (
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
              onSave={(changes) =>
                mutateConfirmed(mutators.maps.update({ id: map.id, ...changes }))
              }
            />
          )}
          {can(access, "map.delete") && (
            <AlertDialog>
              <AlertDialogTrigger render={<Button variant="destructive" />}>
                <TrashIcon /> Delete Map
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {map.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Its Radars are deleted with it. This can’t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={async () => {
                      setDeleting(map.name);
                      const failed = await mutateConfirmed(mutators.maps.delete({ id: map.id }));
                      setDeleting(undefined);
                      // Unless the Member has already moved on to another page.
                      if (failed === undefined && shownMapId.current === map.id) {
                        void navigate({ to: "/maps" });
                      }
                    }}
                  >
                    Delete Map
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
      {error !== undefined && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <MapView
        className="min-h-[480px] flex-1"
        radars={map.radars.map((radar) => ({
          id: radar.id,
          name: radar.name,
          imageUrl: mediaUrl(radar.imageMediaId),
        }))}
        radarId={radarId}
        onRadarChange={onRadarChange}
      />
    </div>
  );
}
