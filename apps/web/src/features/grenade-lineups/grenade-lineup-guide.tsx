import { useQuery } from "@rocicorp/zero/react";
import { PencilIcon, TrashIcon } from "lucide-react";
import { useState } from "react";

import { canChangeGrenadeLineup, mutators, queries } from "@cs-grenade/sync";

import { MarkdownView } from "@/components/markdown/markdown";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useAccess } from "@/features/access/access-provider";
import { useMutate } from "@/features/sync/use-mutate";
import { grenadeLineupFieldsOf, type GrenadeLineupFields } from "./grenade-lineup-form";
import { formatAirTime, grenadeLabels, mouseButtonLabels, movementOf, sideLabels } from "./labels";
import { ImageGallery, VideoPlayer } from "./media-gallery";
import { MediaTab, MediaTabsList, type MediaTabValue } from "./media-tabs";

/**
 * The guide to throwing a Grenade Lineup: its images and video, how to throw, and its
 * description. Members who can change it edit or delete it from here.
 */
export function GrenadeLineupGuide({
  grenadeLineupId,
  onClose,
  onEdit,
}: {
  grenadeLineupId: string;
  onClose: () => void;
  onEdit: (grenadeLineupId: string, fields: GrenadeLineupFields) => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 sm:max-w-6xl sm:p-10">
        <GuideContent grenadeLineupId={grenadeLineupId} onClose={onClose} onEdit={onEdit} />
      </DialogContent>
    </Dialog>
  );
}

function GuideContent({
  grenadeLineupId,
  onClose,
  onEdit,
}: {
  grenadeLineupId: string;
  onClose: () => void;
  onEdit: (grenadeLineupId: string, fields: GrenadeLineupFields) => void;
}) {
  const access = useAccess();
  const [grenadeLineup, details] = useQuery(queries.grenadeLineups.byId({ id: grenadeLineupId }));
  const { mutateConfirmed, error } = useMutate();
  const [deleting, setDeleting] = useState(false);
  const [chosenTab, setChosenTab] = useState<MediaTabValue>();

  if (grenadeLineup === undefined) {
    return (
      <DialogHeader>
        <DialogTitle>
          {details.type === "complete" && !deleting ? "Grenade Lineup not found" : "Loading…"}
        </DialogTitle>
        <DialogDescription>
          {details.type === "complete" && !deleting ? "It may have been deleted." : ""}
        </DialogDescription>
      </DialogHeader>
    );
  }

  const landingSpot = grenadeLineup.landingSpot;
  const map = landingSpot?.radar?.map;
  const subtitle = [
    map?.name,
    landingSpot?.name,
    grenadeLineup.side === "any" ? "Any Side" : sideLabels[grenadeLineup.side],
    grenadeLabels[grenadeLineup.grenade],
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
  const imageIds = grenadeLineup.images.map((image) => image.mediaId);
  const video = grenadeLineup.videoMediaId;
  // Media can arrive a moment after the Grenade Lineup, such as right after it's saved,
  // so the tab shown follows what's there until the Member picks one.
  const tab: MediaTabValue =
    chosenTab === "video" && video !== null
      ? "video"
      : chosenTab === "images" && imageIds.length > 0
        ? "images"
        : imageIds.length > 0
          ? "images"
          : "video";
  const throwDetails: ReadonlyArray<readonly [string, string]> = [
    ["Mouse button", mouseButtonLabels[grenadeLineup.mouseButton]],
    ["Jump throw", grenadeLineup.jumpThrow ? "Yes" : "No"],
    ["Movement", movementOf(grenadeLineup)],
    ...(grenadeLineup.airTime === null
      ? []
      : [["Air time", formatAirTime(grenadeLineup.airTime)] as const]),
  ];
  const canEdit = canChangeGrenadeLineup(access, grenadeLineup, "grenadeLineup.update");
  const canDelete = canChangeGrenadeLineup(access, grenadeLineup, "grenadeLineup.delete");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4 pr-8">
        <DialogHeader className="min-w-0 gap-2">
          <DialogTitle className="text-2xl font-bold break-words sm:text-3xl">
            {grenadeLineup.name}
          </DialogTitle>
          <DialogDescription className="text-sm font-medium text-foreground">
            {subtitle}
          </DialogDescription>
        </DialogHeader>
        {(canEdit || canDelete) && (
          <div className="flex gap-2">
            {canEdit && (
              <Button
                variant="outline"
                onClick={() => onEdit(grenadeLineup.id, grenadeLineupFieldsOf(grenadeLineup))}
              >
                <PencilIcon /> Edit
              </Button>
            )}
            {canDelete && (
              <AlertDialog>
                <AlertDialogTrigger render={<Button variant="destructive" />}>
                  <TrashIcon /> Delete
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {grenadeLineup.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Its images and video are deleted with it. This can’t be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={async () => {
                        setDeleting(true);
                        const failed = await mutateConfirmed(
                          mutators.grenadeLineups.delete({ id: grenadeLineup.id }),
                        );
                        setDeleting(false);
                        if (failed === undefined) onClose();
                      }}
                    >
                      Delete Grenade Lineup
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        )}
      </div>
      {error !== undefined && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {/* The switch sits above both columns, so the media and the details start level. */}
      <Tabs
        value={tab}
        onValueChange={(next: MediaTabValue) => setChosenTab(next)}
        className="gap-4"
      >
        {imageIds.length > 0 && video !== null && (
          <MediaTabsList aria-label="Show">
            <MediaTab value="images">Images</MediaTab>
            <MediaTab value="video">Video</MediaTab>
          </MediaTabsList>
        )}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            {imageIds.length > 0 && (
              <TabsContent value="images">
                <ImageGallery mediaIds={imageIds} title={grenadeLineup.name} />
              </TabsContent>
            )}
            {video !== null && (
              <TabsContent value="video">
                <VideoPlayer mediaId={video} title={grenadeLineup.name} />
              </TabsContent>
            )}
          </div>
          <div className="flex flex-col gap-6 text-sm">
            <dl aria-label="How to throw" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              {throwDetails.map(([term, value]) => (
                <div key={term} className="contents">
                  <dt className="text-muted-foreground">{term}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {grenadeLineup.description !== null && (
              <MarkdownView markdown={grenadeLineup.description} className="leading-relaxed" />
            )}
          </div>
        </div>
      </Tabs>
    </div>
  );
}
