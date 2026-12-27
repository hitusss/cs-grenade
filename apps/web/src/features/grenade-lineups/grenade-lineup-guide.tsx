import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { Array, pipe, Predicate } from "effect";
import { PencilIcon, TrashIcon } from "lucide-react";
import { useState } from "react";

import { canChangeGrenadeLineup, mutators, queries, versionOf } from "@cs-grenade/sync";

import { LoadFailure } from "@/components/content-state";
import { MarkdownView } from "@/components/markdown/markdown";
import { SubmitFailure } from "@/components/submit-failure";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useAccess } from "@/features/access/access-provider";
import { grenadeLabels } from "@/features/grenades/labels";
import { ImageGallery, VideoPlayer } from "@/features/media/media-gallery";
import { MediaTab, MediaTabsList, type MediaTabValue } from "@/features/media/media-tabs";
import { AddedBy } from "@/features/members/added-by";
import { sideNames } from "@/features/sides/labels";
import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import { grenadeLineupFieldsOf, type GrenadeLineupEdit } from "./grenade-lineup-form";
import { formatAirTime, mouseButtonLabels, movementOf } from "./labels";

interface GuideProps {
  grenadeLineupId: string;
  onClose: () => void;
  onEdit: (grenadeLineupId: string, edit: GrenadeLineupEdit) => void;
  onDeleted?: () => void;
  showMapLink?: boolean;
}

export function GrenadeLineupGuide(props: GuideProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto p-4 wrap-anywhere sm:max-w-6xl sm:p-10">
        <GuideContent key={props.grenadeLineupId} {...props} />
      </DialogContent>
    </Dialog>
  );
}

const shownTabOf = (
  pickedTab: MediaTabValue | undefined,
  has: globalThis.Record<MediaTabValue, boolean>,
): MediaTabValue => {
  const defaultTab = has.images ? "images" : "video";
  return pickedTab !== undefined && has[pickedTab] ? pickedTab : defaultTab;
};

function GuideContent({ grenadeLineupId, onClose, onEdit, onDeleted, showMapLink }: GuideProps) {
  const access = useAccess();
  const [grenadeLineup, details] = useQuery(queries.grenadeLineups.byId({ id: grenadeLineupId }));
  const { mutateConfirmed, status } = useMutate();
  const { deletion, confirmDelete } = usePendingDelete(grenadeLineupId);
  const [pickedTab, setPickedTab] = useState<MediaTabValue>();

  if (grenadeLineup === undefined) {
    const reason = Deletion.guards.Deleting(deletion)
      ? EmptyReason.Loading()
      : emptyReasonOf(details);

    return EmptyReason.$match(reason, {
      Loading: () => (
        <DialogHeader>
          <DialogTitle>Loading…</DialogTitle>
        </DialogHeader>
      ),
      Missing: () => (
        <DialogHeader>
          <DialogTitle>Grenade Lineup not found</DialogTitle>
          <DialogDescription>
            It may have been deleted. Close this guide and choose another Grenade Lineup.
          </DialogDescription>
        </DialogHeader>
      ),
      Failed: ({ retry }) => (
        <DialogHeader>
          <DialogTitle>Grenade Lineup unavailable</DialogTitle>
          <LoadFailure subject="this Grenade Lineup" onRetry={retry} />
        </DialogHeader>
      ),
    });
  }

  const landingSpot = grenadeLineup.landingSpot;
  const map = landingSpot?.radar?.map;
  const subtitle = pipe(
    [
      map?.name,
      landingSpot?.name,
      sideNames[grenadeLineup.side],
      grenadeLabels[grenadeLineup.grenade],
    ],
    Array.filter(Predicate.isNotUndefined),
    Array.join(" · "),
  );
  const imageIds = Array.map(grenadeLineup.images, (image) => image.mediaId);
  const video = grenadeLineup.videoMediaId;
  const shownTab = shownTabOf(pickedTab, {
    images: Array.isReadonlyArrayNonEmpty(imageIds),
    video: video !== null,
  });
  const throwDetails: ReadonlyArray<readonly [string, string]> = [
    ["Mouse button", mouseButtonLabels[grenadeLineup.mouseButton]],
    ["Jump throw", grenadeLineup.jumpThrow ? "Yes" : "No"],
    ["Movement", movementOf(grenadeLineup)],
    ...(grenadeLineup.airTime === null
      ? []
      : [["Air time", formatAirTime(grenadeLineup.airTime)] as const]),
  ];
  const canEdit = canChangeGrenadeLineup(access, {
    grenadeLineup,
    permission: "grenadeLineup.update",
  });
  const canDelete = canChangeGrenadeLineup(access, {
    grenadeLineup,
    permission: "grenadeLineup.delete",
  });

  return (
    <div className="flex flex-col gap-6">
      <DialogHeader className="min-w-0 gap-2 pr-8">
        <DialogTitle className="text-2xl font-bold break-words sm:text-3xl">
          {grenadeLineup.name}
        </DialogTitle>
        <DialogDescription className="text-sm font-medium text-foreground">
          {subtitle}
        </DialogDescription>
        {grenadeLineup.createdById !== null && <AddedBy memberId={grenadeLineup.createdById} />}
      </DialogHeader>
      <SubmitFailure status={status} />
      <Tabs
        value={shownTab}
        onValueChange={(next: MediaTabValue) => setPickedTab(next)}
        className="gap-4"
      >
        {Array.isReadonlyArrayNonEmpty(imageIds) && video !== null && (
          <MediaTabsList aria-label="Show">
            <MediaTab value="images">Images</MediaTab>
            <MediaTab value="video">Video</MediaTab>
          </MediaTabsList>
        )}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            {Array.isReadonlyArrayNonEmpty(imageIds) && (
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
              {Array.map(throwDetails, ([term, value]) => (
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
      {(showMapLink || canEdit || canDelete) && (
        <DialogFooter>
          {showMapLink && map && landingSpot && (
            <Link
              className={buttonVariants({ variant: "outline", className: "sm:mr-auto" })}
              to="/maps/$mapId"
              params={{ mapId: map.id }}
              search={{
                radar: landingSpot.radarId,
                landingSpot: landingSpot.id,
                grenadeLineup: grenadeLineup.id,
                side: grenadeLineup.side,
                grenade: grenadeLineup.grenade,
              }}
            >
              View on Map
            </Link>
          )}
          {canEdit && (
            <Button
              variant="outline"
              onClick={() =>
                onEdit(grenadeLineup.id, {
                  expectedVersion: versionOf(grenadeLineup),
                  fields: grenadeLineupFieldsOf(grenadeLineup),
                })
              }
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
                    onClick={() =>
                      void confirmDelete({
                        name: grenadeLineup.name,
                        mutation: mutateConfirmed(
                          mutators.grenadeLineups.delete({ id: grenadeLineup.id }),
                        ),
                        onDeleted: () => {
                          onDeleted?.();
                          onClose();
                        },
                      })
                    }
                  >
                    Delete Grenade Lineup
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </DialogFooter>
      )}
    </div>
  );
}
