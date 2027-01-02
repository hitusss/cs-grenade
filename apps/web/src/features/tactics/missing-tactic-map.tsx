import type { QueryResultDetails } from "@rocicorp/zero";

import { MapIcon } from "lucide-react";

import { ContentState } from "@/components/content-state";
import { useAccess } from "@/features/access/access-provider";
import { noMapsHintOf } from "@/features/maps/no-maps-hint";
import { EmptyResult } from "@/features/sync/empty-result";

export function MissingTacticMap({
  isChosen,
  hasMaps,
  mapDetails,
}: {
  isChosen: boolean;
  hasMaps: boolean;
  mapDetails: QueryResultDetails;
}) {
  const access = useAccess();
  const prompt = hasMaps
    ? "Choose a Map to see its Radar."
    : noMapsHintOf(access, { adding: "a Tactic" });
  const content = (
    <ContentState
      icon={MapIcon}
      title={isChosen ? "Map not found. Return to Tactics and choose another Tactic." : prompt}
    />
  );

  return hasMaps && !isChosen ? (
    content
  ) : (
    <EmptyResult details={mapDetails} loadingLabel="Loading Map…" subject="the Map">
      {content}
    </EmptyResult>
  );
}
