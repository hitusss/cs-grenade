import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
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
import { usePendingDelete } from "@/features/maps/use-pending-delete";
import { MemberAvatar } from "@/features/members/member-avatar";
import { useMutate } from "@/features/sync/use-mutate";
import { grenadeLineupFieldsOf, type GrenadeLineupFields } from "./grenade-lineup-form";
import { formatAirTime, grenadeLabels, mouseButtonLabels, movementOf, sideLabels } from "./labels";
import { ImageGallery, VideoPlayer } from "./media-gallery";
import { MediaTab, MediaTabsList, type MediaTabValue } from "./media-tabs";

interface GuideProps {
  grenadeLineupId: string;
  onClose: () => void;
  onEdit: (grenadeLineupId: string, fields: GrenadeLineupFields) => void;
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
  has: Record<MediaTabValue, boolean>,
): MediaTabValue =>
  pickedTab !== undefined && has[pickedTab] ? pickedTab : has.images ? "images" : "video";

function GuideContent({ grenadeLineupId, onClose, onEdit, onDeleted, showMapLink }: GuideProps) {
  const access = useAccess();
  const [grenadeLineup, details] = useQuery(queries.grenadeLineups.byId({ id: grenadeLineupId }));
  const { mutateConfirmed, error } = useMutate();
  const { deleting, confirmDelete } = usePendingDelete(grenadeLineupId);
  const [pickedTab, setPickedTab] = useState<MediaTabValue>();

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
  const shownTab = shownTabOf(pickedTab, { images: imageIds.length > 0, video: video !== null });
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
      <DialogHeader className="min-w-0 gap-2 pr-8">
        <DialogTitle className="text-2xl font-bold break-words sm:text-3xl">
          {grenadeLineup.name}
        </DialogTitle>
        <DialogDescription className="text-sm font-medium text-foreground">
          {subtitle}
        </DialogDescription>
        {grenadeLineup.createdById !== null && <AddedBy memberId={grenadeLineup.createdById} />}
      </DialogHeader>
      {error !== undefined && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Tabs
        value={shownTab}
        onValueChange={(next: MediaTabValue) => setPickedTab(next)}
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
                    onClick={() =>
                      void confirmDelete(
                        grenadeLineup.name,
                        mutateConfirmed(mutators.grenadeLineups.delete({ id: grenadeLineup.id })),
                        () => {
                          onDeleted?.();
                          onClose();
                        },
                      )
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

function AddedBy({ memberId }: { memberId: string }) {
  const [member] = useQuery(queries.members.byId({ id: memberId }));
  if (member === undefined) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      Added by
      <Link
        to="/members/$memberId"
        params={{ memberId: member.id }}
        className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground hover:underline"
      >
        <MemberAvatar member={member} className="size-5" />
        <span className="truncate">{member.name}</span>
      </Link>
    </p>
  );
}
