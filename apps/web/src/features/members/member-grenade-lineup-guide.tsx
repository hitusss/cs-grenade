import { useQuery } from "@rocicorp/zero/react";

import { mediaUrl } from "@cs-grenade/contracts/media";
import { canChangeGrenadeLineup, queries, type GrenadeLineup } from "@cs-grenade/sync";

import { useAccess } from "@/features/access/access-provider";
import { GrenadeLineupGuide } from "@/features/grenade-lineups/grenade-lineup-guide";
import { useGrenadeLineupEditor } from "@/features/grenade-lineups/use-grenade-lineup-editor";

export function MemberGrenadeLineupGuide({
  entry,
  mapId,
  onClose,
}: {
  entry: GrenadeLineup;
  mapId: string;
  onClose: () => void;
}) {
  const canEdit = canChangeGrenadeLineup(useAccess(), entry, "grenadeLineup.update");
  const [map] = useQuery(queries.maps.byId({ id: mapId }), { enabled: canEdit });
  const [landingSpots] = useQuery(queries.grenadeLineups.landingSpotsOfMap({ mapId }), {
    enabled: canEdit,
  });
  const editor = useGrenadeLineupEditor({
    radars: (map?.radars ?? []).map((radar) => ({
      id: radar.id,
      name: radar.name,
      imageUrl: mediaUrl(radar.imageMediaId),
    })),
    landingSpots,
    filter: entry,
    onSaved: onClose,
  });
  return editor.isOpen ? (
    editor.dialog
  ) : (
    <GrenadeLineupGuide
      grenadeLineupId={entry.id}
      onClose={onClose}
      onEdit={editor.edit}
      showMapLink
    />
  );
}
