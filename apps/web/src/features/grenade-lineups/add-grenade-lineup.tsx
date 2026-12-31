import { useQuery } from "@rocicorp/zero/react";
import { Array, Option, pipe } from "effect";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { queries } from "@cs-grenade/sync";

import { LoadFailure } from "@/components/content-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MapName } from "@/features/maps/map-name";
import { viewedRadarOf } from "@/features/maps/viewed-radar";
import { EmptyReason, emptyReasonOf } from "@/features/sync/empty-reason";
import { sortedByName } from "@/lib/names";
import { defaultFilter } from "./grenade-lineup-filter";
import { useGrenadeLineupEditor } from "./use-grenade-lineup-editor";

export function AddGrenadeLineup() {
  const [maps, mapDetails] = useQuery(queries.maps.list());
  const [mapId, setMapId] = useState(Option.none<string>());
  const [landingSpots, landingSpotDetails] = useQuery(
    Option.isSome(mapId) && queries.grenadeLineups.landingSpotsOfMap({ mapId: mapId.value }),
  );
  const radars = pipe(
    maps,
    Array.findFirst((map) => Option.contains(mapId, map.id)),
    Option.match({ onNone: () => [], onSome: (map) => Array.map(map.radars, viewedRadarOf) }),
  );
  const editor = useGrenadeLineupEditor({
    radars,
    landingSpots: landingSpots ?? [],
    requiredData: [landingSpotDetails],
    filter: defaultFilter,
    onSaved: () => {},
  });

  if (Array.isReadonlyArrayEmpty(maps)) {
    return EmptyReason.$match(emptyReasonOf(mapDetails), {
      Loading: () => null,
      Missing: () => (
        <p className="text-sm text-muted-foreground">Add a Map before adding a Grenade Lineup.</p>
      ),
      Failed: ({ retry }) => <LoadFailure subject="Maps" onRetry={retry} />,
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>
          <PlusIcon />
          Add Grenade Lineup
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Choose a Map</DropdownMenuLabel>
            {Array.map(sortedByName(maps), (map) => (
              <DropdownMenuItem
                key={map.id}
                onClick={() => {
                  setMapId(Option.some(map.id));
                  editor.add();
                }}
              >
                <MapName map={map} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {editor.dialog}
    </>
  );
}
