import type { GrenadeLineupEdit } from "./grenade-lineup-form";
import type { MediaTabValue } from "@/features/media/media-tabs";

import { useQuery } from "@rocicorp/zero/react";
import { Link } from "@tanstack/react-router";
import { Array, Option, pipe, Predicate } from "effect";
import { PencilIcon } from "lucide-react";
import { useState } from "react";

import { canChangeContent, queries, versionOf } from "@cs-grenade/sync";

import { LoadFailure, LoadingState } from "@/components/content-state";
import { MarkdownView } from "@/components/markdown/markdown";
import { SubmitFailure } from "@/components/submit-failure";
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
import { grenadeLineupViewOf } from "@/features/maps/map-page-view";
import { ImageGallery, VideoPlayer } from "@/features/media/media-gallery";
import { MediaTab, MediaTabsList } from "@/features/media/media-tabs";
import { AddedBy } from "@/features/members/added-by";
import { sideLabels } from "@/features/sides/labels";
import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";
import { useMutate } from "@/features/sync/use-mutate";
import { Deletion, usePendingDelete } from "@/features/sync/use-pending-delete";
import { DeleteGrenadeLineupButton } from "./delete-grenade-lineup-button";
import { deleteGrenadeLineup } from "./grenade-lineup-actions";
import { grenadeLineupFieldsOf } from "./grenade-lineup-form";
import { formatAirTime, formatMovement, mouseButtonLabels } from "./labels";

interface GrenadeLineupGuideProps {
  grenadeLineupId: string;
  onClose: () => void;
  onEdit: (grenadeLineupId: string, edit: GrenadeLineupEdit) => void;
  onDeleted?: () => void;
  showMapLink?: boolean;
}

export function GrenadeLineupGuide(props: GrenadeLineupGuideProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto p-4 wrap-anywhere sm:max-w-6xl sm:p-10">
        <GuideContent key={props.grenadeLineupId} {...props} />
      </DialogContent>
    </Dialog>
  );
}

const shownTabOf = (
  pickedTab: Option.Option<MediaTabValue>,
  has: globalThis.Record<MediaTabValue, boolean>,
): MediaTabValue =>
  pipe(
    pickedTab,
    Option.filter((tab) => has[tab]),
    Option.getOrElse(() => (has.images ? "images" : "video")),
  );

function GuideProgress({ label }: { label: string }) {
  return (
    <DialogHeader>
      <DialogTitle className="sr-only">{label}</DialogTitle>
      <LoadingState label={label} />
    </DialogHeader>
  );
}

function GuideContent({
  grenadeLineupId,
  onClose,
  onEdit,
  onDeleted,
  showMapLink,
}: GrenadeLineupGuideProps) {
  const access = useAccess();
  const [grenadeLineup, details] = useQuery(queries.grenadeLineups.byId({ id: grenadeLineupId }));
  const { mutateConfirmed, status } = useMutate();
  const { deletion, confirmDelete } = usePendingDelete(grenadeLineupId);
  const [pickedTab, setPickedTab] = useState(Option.none<MediaTabValue>());

  if (Deletion.guards.Deleting(deletion)) {
    return <GuideProgress label={`Deleting ${deletion.name}…`} />;
  }

  if (grenadeLineup === undefined) {
    return EmptyReason.$match(emptyReasonOf(details), {
      Loading: () => <GuideProgress label="Loading Grenade Lineup…" />,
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
      sideLabels[grenadeLineup.side],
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
    ["Mouse Button", mouseButtonLabels[grenadeLineup.mouseButton]],
    ["Jump Throw", grenadeLineup.jumpThrow ? "Yes" : "No"],
    ["Movement", formatMovement(grenadeLineup)],
    ...(grenadeLineup.airTime === null
      ? []
      : [["Air Time", formatAirTime(grenadeLineup.airTime)] as const]),
  ];
  const createdById = Option.fromNullishOr(grenadeLineup.createdById);
  const content = "grenadeLineup";
  const canEdit = canChangeContent(access, { content, action: "update", createdById });
  const canDelete = canChangeContent(access, { content, action: "delete", createdById });

  return (
    <div className="flex flex-col gap-6">
      <DialogHeader className="min-w-0 gap-2 pr-8">
        <DialogTitle className="text-2xl font-bold break-words sm:text-3xl">
          {grenadeLineup.name}
        </DialogTitle>
        <DialogDescription className="text-sm font-medium text-foreground">
          {subtitle}
        </DialogDescription>
        {Option.isSome(createdById) && <AddedBy memberId={createdById.value} />}
      </DialogHeader>
      <SubmitFailure status={status} />
      <Tabs
        value={shownTab}
        onValueChange={(next: MediaTabValue) => setPickedTab(Option.some(next))}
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
              search={grenadeLineupViewOf(grenadeLineup, landingSpot)}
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
              <PencilIcon /> Edit Grenade Lineup
            </Button>
          )}
          {canDelete && (
            <DeleteGrenadeLineupButton
              grenadeLineup={grenadeLineup}
              onConfirm={() =>
                void confirmDelete({
                  name: grenadeLineup.name,
                  mutation: mutateConfirmed(deleteGrenadeLineup(grenadeLineup.id)),
                  onDeleted: () => {
                    onDeleted?.();
                    onClose();
                  },
                })
              }
            />
          )}
        </DialogFooter>
      )}
    </div>
  );
}
